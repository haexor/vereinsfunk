import {
  ConsentListItemSchema,
  CreateConsentRecordFieldsSchema,
  OrganizationConsentTextSchema,
  RevokeConsentRequestSchema,
  SupersedeConsentRequestSchema,
  UpdateOrganizationConsentTextRequestSchema,
  UuidSchema,
  type ConsentScope,
} from '@vereinsfunk/contracts'
import type { FastifyInstance } from 'fastify'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import {
  ALLOWED_EVIDENCE_MIME,
  computeConsentRecordStatus,
  assignmentsOfDirectoryPerson,
  computeConsentValidity,
  currentOrganizationConsentText,
  DEFAULT_CONSENT_TEXT_VERSION,
  describeConsentScope,
  loadConsentRecordForScope,
  mapConsentRecordRow,
  replacePaperConsents,
} from '../services/consent.js'
import type { ApiRouteContext } from './context.js'
import {
  CONSENT_RECORD_SELECT,
  createAuditRecorder,
  type ConsentRecordRow,
} from './shared.js'
import { purgeCardPhotosAfterRevocation } from '../services/cardPhotos.js'
import { isAnyMemberOfOrganization, resolveDirectoryScope, toPermissionScope } from '../services/scopeAuthorization.js'
import { fetchAllRows, fetchAllRowsForIds } from '../supabase.js'
import type { PermissionScope } from '../auth.js'
import { departmentScopesOfPerson, departmentsOfPerson, loadAssignments, type AssignmentRow } from '../services/personGroups.js'

function sameConsentScope(left: ConsentScope, right: ConsentScope): boolean {
  const sameSet = (a: readonly string[] | null, b: readonly string[] | null): boolean => {
    if (a === null || b === null) return a === b
    const sortedA = [...a].sort()
    const sortedB = [...b].sort()
    return sortedA.length === sortedB.length && sortedA.every((value, index) => value === sortedB[index])
  }

  return sameSet(left.purposes, right.purposes)
    && sameSet(left.platforms, right.platforms)
    && sameSet(left.mediaKinds, right.mediaKinds)
    && sameSet(left.contexts, right.contexts)
    && left.namingAllowed === right.namingAllowed
    && sameSet(left.departmentIds, right.departmentIds)
}

export function registerConsentRoutes(app: FastifyInstance, context: ApiRouteContext): void {
  const { requireAuth, requirePermission, requirePermissionInAnyScope, supabaseClients } = context
  const recordAuditEvent = createAuditRecorder(supabaseClients)

  app.get('/v1/organizations/:id/consent-text', async (request, reply) => {
    if (!(await requireAuth(request, reply))) return
    const params = z.object({ id: UuidSchema }).parse(request.params)
    const client = supabaseClients.forUser(request.auth!.accessToken)
    if (!(await isAnyMemberOfOrganization(client, request.auth!.userId, params.id))) {
      return reply.code(403).send({ error: 'forbidden', correlationId: request.id })
    }
    const text = await currentOrganizationConsentText(client, params.id)
    return reply.code(200).send(
      OrganizationConsentTextSchema.parse({
        id: text.id ?? DEFAULT_CONSENT_TEXT_VERSION, organizationId: params.id, body: text.body,
        createdAt: text.createdAt, isDefaultTemplate: text.id === null,
      }),
    )
  })

  app.put('/v1/organizations/:id/consent-text', async (request, reply) => {
    if (!(await requireAuth(request, reply))) return
    const params = z.object({ id: UuidSchema }).parse(request.params)
    const input = UpdateOrganizationConsentTextRequestSchema.parse(request.body)
    if (!(await requirePermission(request, reply, 'consent.manage', { organizationId: params.id }))) return
    const service = supabaseClients.forService()
    const insert = await service.from('organization_consent_texts').insert({
      organization_id: params.id, body: input.body, created_by: request.auth!.userId,
    }).select('id, body, created_at').single()
    if (insert.error) throw insert.error
    await recordAuditEvent(request, { organizationId: params.id, action: 'consent_text.updated', entityType: 'organization_consent_texts', entityId: insert.data.id as string })
    return reply.code(201).send(
      OrganizationConsentTextSchema.parse({
        id: insert.data.id, organizationId: params.id, body: insert.data.body, createdAt: insert.data.created_at, isDefaultTemplate: false,
      }),
    )
  })

  // Registratur einer Papiererklaerung (Plan 015, Abschnitt 2). Multipart wie
  // POST /v1/brand/assets, aber die Nachweisdatei ist optional: request.parts() statt
  // request.file(), weil file() ohne Dateiteil gar keine Felder liefert. Ohne Datei bleibt
  // evidence_path NULL (wie nach Ablauf der Nachweisfrist). Digitale Einwilligungen
  // (origin='digital') entstehen ausschliesslich ueber den oeffentlichen Anfrage-Antwort-Fluss
  // unten, nicht hier.
  app.post('/v1/consents', async (request, reply) => {
    if (!(await requireAuth(request, reply))) return

    let fields: z.infer<typeof CreateConsentRecordFieldsSchema>
    let evidence: { buffer: Buffer; mimetype: string } | null = null
    try {
      const rawFields: Record<string, unknown> = {}
      for await (const part of request.parts()) {
        // Der Dateistrom muss innerhalb der Schleife gelesen werden, sonst blockiert busboy.
        if (part.type === 'file') evidence = { buffer: await part.toBuffer(), mimetype: part.mimetype }
        else rawFields[part.fieldname] = part.value
      }
      const scopeStructuredRaw = rawFields.scopeStructured
      if (typeof scopeStructuredRaw === 'string') rawFields.scopeStructured = JSON.parse(scopeStructuredRaw)
      fields = CreateConsentRecordFieldsSchema.parse(rawFields)
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 'FST_REQ_FILE_TOO_LARGE') {
        return reply.code(413).send({ error: 'file_too_large', correlationId: request.id })
      }
      if (error instanceof z.ZodError || error instanceof SyntaxError) return reply.code(400).send({ error: 'invalid_request', correlationId: request.id })
      throw error
    }
    if (evidence && !ALLOWED_EVIDENCE_MIME.has(evidence.mimetype)) return reply.code(400).send({ error: 'invalid_file_type', correlationId: request.id })

    const client = supabaseClients.forUser(request.auth!.accessToken)
    const departmentId: string | null = fields.departmentId ?? null
    let assignments: AssignmentRow[] = []
    if (fields.directoryPersonId) {
      const person = await client.from('directory_people').select('organization_id, is_minor').eq('id', fields.directoryPersonId).maybeSingle()
      if (person.error) throw person.error
      if (!person.data || person.data.organization_id !== fields.organizationId) return reply.code(404).send({ error: 'not_found', correlationId: request.id })
      // Vertrauen gilt der Person, nicht dem Risiko fuer Dritte (plans/README.md) -- eine
      // minderjaehrige Person kann sich nicht selbst rechtsverbindlich einwilligen, auch nicht
      // auf Papier. Derselbe Fund/derselbe Guard wie bei POST /v1/consent-requests.
      if (person.data.is_minor && fields.signerRole !== 'guardian') {
        return reply.code(400).send({ error: 'guardian_required_for_minor', correlationId: request.id })
      }
      assignments = await loadAssignments(supabaseClients.forService(), fields.directoryPersonId)
    } else if (departmentId) {
      // Wie resolveInvitationScope/resolveDirectoryScope an anderer Stelle: departmentId kommt
      // hier ungeprueft vom Aufrufer und darf nicht ohne Verifikation gegen organizationId in den
      // Rechtescope einfliessen (gefunden im Code-Review).
      // Service Role, weil RLS einer reinen Mannschaftsrolle die Abteilung nicht zeigt.
      const resolved = await resolveDirectoryScope(supabaseClients.forService(), fields.organizationId, departmentId, null)
      if (!resolved) return reply.code(404).send({ error: 'not_found', correlationId: request.id })
    }
    const scopes = fields.directoryPersonId ? departmentScopesOfPerson(fields.organizationId, assignments) : [toPermissionScope(fields.organizationId, departmentId)]
    if (!(await requirePermissionInAnyScope(request, reply, ['consent.manage'], scopes))) return

    const departmentIds = fields.directoryPersonId ? departmentsOfPerson(assignments) : departmentId ? [departmentId] : []
    const validity = await computeConsentValidity(client, fields.organizationId, departmentIds, fields.signedAt)

    const service = supabaseClients.forService()
    const consentId = randomUUID()
    const objectPath = evidence ? `organizations/${fields.organizationId}/consents/${consentId}/nachweis` : null
    if (evidence && objectPath) {
      const upload = await service.storage.from('raw-media').upload(objectPath, evidence.buffer, { contentType: evidence.mimetype })
      if (upload.error) throw upload.error
    }

    const insert = await service
      .from('consent_records')
      .insert({
        id: consentId,
        organization_id: fields.organizationId,
        directory_person_id: fields.directoryPersonId ?? null,
        // Pflichtfeld seit der urspruenglichen Content-Pipeline-Migration (not null, auch nach der
        // Ergaenzung von directory_person_id in Paket 014) -- bei einer echten Personenzuordnung
        // dient die stabile UUID selbst als Referenz, es wird kein zusaetzlicher Wert erfunden.
        pseudonymous_subject_ref: fields.pseudonymousSubjectRef ?? fields.directoryPersonId,
        scope: fields.scope ?? describeConsentScope(fields.scopeStructured).join(' '),
        scope_structured: fields.scopeStructured,
        origin: 'paper',
        evidence_bucket: 'raw-media',
        evidence_path: objectPath,
        signed_at: fields.signedAt,
        signer_name: fields.signerName ?? null,
        signer_role: fields.signerRole,
        guardian_confirmed: fields.guardianConfirmed,
        valid_from: validity.validFrom,
        valid_until: validity.validUntil,
        created_by: request.auth!.userId,
      })
      .select(CONSENT_RECORD_SELECT)
      .single()
    if (insert.error) {
      // Ohne Zeile verweist nichts mehr auf die Nachweisdatei -- keine Aufbewahrungsregel faende sie
      // je, eine private Unterschrift bliebe dauerhaft im Bucket liegen.
      if (objectPath) {
        const removed = await service.storage.from('raw-media').remove([objectPath])
        if (removed.error) request.log.error({ err: removed.error, correlationId: request.id }, 'consent evidence cleanup failed')
      }
      throw insert.error
    }

    // Das neuere Formular gilt: ein frueheres liefe sonst mit seinem womoeglich weiteren Umfang daneben weiter.
    // Ein noch nicht oder nicht mehr gueltiges Formular loest nichts ab.
    const status = computeConsentRecordStatus({
      superseded_by: null, revoked_at: null, signer_role: fields.signerRole, guardian_confirmed: fields.guardianConfirmed, valid_from: validity.validFrom, valid_until: validity.validUntil,
    }, new Date())
    const supersedes = fields.directoryPersonId && (status === 'valid' || status === 'expiring_soon')
      ? await replacePaperConsents(service, {
        organizationId: fields.organizationId, personId: fields.directoryPersonId, successorId: consentId, signedAt: fields.signedAt, createdAt: (insert.data as ConsentRecordRow).created_at,
      })
      : []

    await recordAuditEvent(request, { organizationId: fields.organizationId, action: 'consent.registered', entityType: 'consent_records', entityId: consentId, metadata: { supersedes } })
    if (supersedes.length > 0) await purgeCardPhotosAfterRevocation(service, request.log, insert.data as ConsentRecordRow)
    return reply.code(201).send(mapConsentRecordRow(insert.data as ConsentRecordRow, new Date()))
  })

  app.get('/v1/consents', async (request, reply) => {
    if (!(await requireAuth(request, reply))) return
    const query = z.object({ organizationId: UuidSchema, departmentId: UuidSchema.optional(), teamId: UuidSchema.optional(), directoryPersonId: UuidSchema.optional() })
      .refine((value) => !(value.teamId && value.directoryPersonId), { message: 'teamId and directoryPersonId are mutually exclusive' })
      .parse(request.query)
    // Resolve an explicitly requested person before authorizing. Otherwise a caller with post.edit
    // in department A could authorize against A while reading consents for a person in department B.
    const client = supabaseClients.forUser(request.auth!.accessToken)
    let personScopes: PermissionScope[] | null = null
    if (query.directoryPersonId) {
      const assignments = await assignmentsOfDirectoryPerson(client, supabaseClients.forService(), query.organizationId, query.directoryPersonId)
      if (assignments === 'not_found' || (query.departmentId !== undefined && !departmentsOfPerson(assignments).includes(query.departmentId))) {
        return reply.code(404).send({ error: 'directory_person_not_found', correlationId: request.id })
      }
      personScopes = query.departmentId ? [toPermissionScope(query.organizationId, query.departmentId)] : departmentScopesOfPerson(query.organizationId, assignments)
    }
    // Im Bereich einer Mannschaft nur die Einwilligungen ihrer eigenen Personen, nicht die der Abteilung.
    const scope = query.teamId
      ? await resolveDirectoryScope(supabaseClients.forService(), query.organizationId, query.departmentId ?? null, query.teamId)
      : toPermissionScope(query.organizationId, query.departmentId)
    if (scope === null) return reply.code(404).send({ error: 'not_found', correlationId: request.id })
    // Plan 045, PR 0 Schritt 3: zusaetzlich zu consent.manage (Vereinsverwaltung) auch post.edit --
    // wer beim Markieren einer Gesichtsregion eine bestehende Einwilligung verknuepfen darf
    // (foto-anhaengende Autor:innen), muss dieselbe Liste einsehen koennen, nicht nur eine
    // Vereinsverwaltung. Betreiberentscheidung, 2026-08-18.
    if (!(await requirePermissionInAnyScope(request, reply, ['consent.manage', 'post.edit'], query.teamId ? [scope] : personScopes ?? [scope]))) return

    const service = supabaseClients.forService()
    let directoryPersonIds: string[] | null = null
    if (query.directoryPersonId) {
      directoryPersonIds = [query.directoryPersonId]
    } else if (query.departmentId) {
      const people = await fetchAllRows<{ id: string }>((from, to) => {
        const columns: string = 'id, chosen:directory_person_assignments!inner(id)'
        const inDepartment = service.from('directory_people').select(columns).eq('organization_id', query.organizationId).eq('chosen.department_id', query.departmentId!)
        return (query.teamId ? inDepartment.eq('chosen.team_id', query.teamId) : inDepartment).order('id', { ascending: true }).range(from, to) as never
      })
      directoryPersonIds = people.map((person) => person.id)
      if (directoryPersonIds.length === 0) return reply.code(200).send([])
    }
    // Seitenweise und in Id-Bloecken: max_rows schnitte die Liste sonst bei 1000 Zeilen still ab,
    // und eine ganze Abteilung als eine .in()-Liste sprengt die Laenge der Request-URL.
    const rows = directoryPersonIds
      ? await fetchAllRowsForIds<ConsentRecordRow>(directoryPersonIds, (batch, from, to) =>
          service.from('consent_records').select(CONSENT_RECORD_SELECT).eq('organization_id', query.organizationId).in('directory_person_id', batch).order('id', { ascending: true }).range(from, to),
        )
      : await fetchAllRows<ConsentRecordRow>((from, to) =>
          service.from('consent_records').select(CONSENT_RECORD_SELECT).eq('organization_id', query.organizationId).order('id', { ascending: true }).range(from, to),
        )
    // Stabile Seitengrenzen brauchen die eindeutige id als Ordnung; die Antwort bleibt neueste zuerst.
    rows.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
    const personIds = [...new Set(rows.flatMap((row) => row.directory_person_id ?? []))]
    const people = await fetchAllRowsForIds<{ id: string; first_name: string; last_name: string }>(personIds, (batch, from, to) =>
      service.from('directory_people').select('id, first_name, last_name').eq('organization_id', query.organizationId).in('id', batch).order('id', { ascending: true }).range(from, to),
    )
    const names = new Map(people.map((person) => [person.id, `${person.first_name} ${person.last_name}`]))
    const now = new Date()
    return reply.code(200).send(rows.map((row) => ConsentListItemSchema.parse({ ...mapConsentRecordRow(row, now), personName: names.get(row.directory_person_id ?? '') ?? null })))
  })

  app.get('/v1/consents/:id', async (request, reply) => {
    if (!(await requireAuth(request, reply))) return
    const params = z.object({ id: UuidSchema }).parse(request.params)
    const loaded = await loadConsentRecordForScope(supabaseClients.forService(), params)
    if (loaded === 'not_found') return reply.code(404).send({ error: 'not_found', correlationId: request.id })
    if (!(await requirePermissionInAnyScope(request, reply, ['consent.manage'], loaded.scopes))) return
    return reply.code(200).send(mapConsentRecordRow(loaded.row, new Date()))
  })

  // Kurzlebige signierte URL statt eines dauerhaften Links (Plan 015, Abschnitt 2): Nachweise sind
  // private Dokumente mit Unterschriften. download:true erzwingt Content-Disposition: attachment
  // fuer PDFs -- ein PDF wird nie inline angezeigt (dieselbe Ueberlegung wie bei SVG in Paket 009).
  app.get('/v1/consents/:id/evidence-url', async (request, reply) => {
    if (!(await requireAuth(request, reply))) return
    const params = z.object({ id: UuidSchema }).parse(request.params)
    const service = supabaseClients.forService()
    const loaded = await loadConsentRecordForScope(service, params)
    if (loaded === 'not_found') return reply.code(404).send({ error: 'not_found', correlationId: request.id })
    if (!(await requirePermissionInAnyScope(request, reply, ['consent.manage'], loaded.scopes))) return
    const evidence = await service.from('consent_records').select('evidence_bucket, evidence_path').eq('id', params.id).single()
    if (evidence.error) throw evidence.error
    // Ohne hochgeladene Datei oder nach Ablauf der Nachweisfrist (retention.ts) ist evidence_path NULL;
    // eine digitale Einwilligung verweist dort auf ihre Anfrage statt auf eine Datei.
    if (!(evidence.data.evidence_path as string | null)?.startsWith('organizations/')) return reply.code(404).send({ error: 'evidence_not_found', correlationId: request.id })
    const signed = await service.storage.from(evidence.data.evidence_bucket as string).createSignedUrl(evidence.data.evidence_path as string, 300, { download: true })
    if (signed.error) throw signed.error
    await recordAuditEvent(request, { organizationId: loaded.row.organization_id, action: 'consent.evidence_viewed', entityType: 'consent_records', entityId: params.id })
    return reply.code(200).send({ signedUrl: signed.data.signedUrl, expiresAt: new Date(Date.now() + 300_000).toISOString() })
  })

  app.post('/v1/consents/:id/revoke', async (request, reply) => {
    if (!(await requireAuth(request, reply))) return
    const params = z.object({ id: UuidSchema }).parse(request.params)
    const input = RevokeConsentRequestSchema.parse(request.body)
    const service = supabaseClients.forService()
    const loaded = await loadConsentRecordForScope(service, params)
    if (loaded === 'not_found') return reply.code(404).send({ error: 'not_found', correlationId: request.id })
    if (!(await requirePermissionInAnyScope(request, reply, ['consent.manage'], loaded.scopes))) return
    if (loaded.row.revoked_at !== null) return reply.code(409).send({ error: 'already_revoked', correlationId: request.id })

    // .is('revoked_at', null) macht Pruefung und Schreibvorgang atomar -- der vorige Read-Check
    // allein liesse zwei gleichzeitige Widerrufe den zweiten Grund/Widerrufenden ueberschreiben
    // (gefunden im Code-Review, gleiches Muster wie die oeffentliche Widerrufsroute unten).
    const update = await service
      .from('consent_records')
      .update({ revoked_at: new Date().toISOString(), revoked_by: input.revokedBy, revocation_reason: input.reason ?? null })
      .eq('id', params.id)
      .is('revoked_at', null)
      .select(CONSENT_RECORD_SELECT)
      .maybeSingle()
    if (update.error) throw update.error
    if (!update.data) return reply.code(409).send({ error: 'already_revoked', correlationId: request.id })
    // Kaskade (offene Freigaben invalidieren, geplante Publikationen stornieren) laeuft im
    // Trigger invalidate_approval_after_consent_revocation, nicht hier -- dasselbe Muster wie bei
    // invalidate_approvals_for_media_change/invalidate_approvals_for_fixture_change.
    await recordAuditEvent(request, { organizationId: loaded.row.organization_id, action: 'consent.revoked', entityType: 'consent_records', entityId: params.id, metadata: { revokedBy: input.revokedBy } })
    await purgeCardPhotosAfterRevocation(service, request.log, loaded.row)
    return reply.code(200).send(mapConsentRecordRow(update.data as ConsentRecordRow, new Date()))
  })

  // Neue Version statt Bearbeitung (Plan 015: "eine Einwilligung wird nie bearbeitet"). Die alte
  // Zeile bleibt bestehen und wird per superseded_by verkettet -- evaluateConsent haelt eine
  // abgeloeste Zeile fuer nie gueltig, unabhaengig von jeder anderen Pruefung.
  app.post('/v1/consents/:id/supersede', async (request, reply) => {
    if (!(await requireAuth(request, reply))) return
    const params = z.object({ id: UuidSchema }).parse(request.params)
    const input = SupersedeConsentRequestSchema.parse(request.body)
    const client = supabaseClients.forUser(request.auth!.accessToken)
    const service = supabaseClients.forService()
    const loaded = await loadConsentRecordForScope(service, params)
    if (loaded === 'not_found') return reply.code(404).send({ error: 'not_found', correlationId: request.id })
    if (!(await requirePermissionInAnyScope(request, reply, ['consent.manage'], loaded.scopes))) return
    if (loaded.row.superseded_by !== null) return reply.code(409).send({ error: 'already_superseded', correlationId: request.id })
    // Eine widerrufene Einwilligung bleibt widerrufen: die Nachfolgerin truege keinen revoked_at
    // und machte den Widerruf stillschweigend rueckgaengig ("Widerruf gewinnt immer", Plan 015).
    if (loaded.row.revoked_at !== null) return reply.code(409).send({ error: 'already_revoked', correlationId: request.id })

    // Derselbe Fund/derselbe Guard wie bei POST /v1/consents und POST /v1/consent-requests: die
    // Abloesung darf eine minderjaehrige Person nicht nachtraeglich auf signerRole='self' setzen.
    if (loaded.row.directory_person_id) {
      const person = await client.from('directory_people').select('is_minor').eq('id', loaded.row.directory_person_id).single()
      if (person.error) throw person.error
      if (person.data.is_minor && input.signerRole !== 'guardian') {
        return reply.code(400).send({ error: 'guardian_required_for_minor', correlationId: request.id })
      }
    }

    const validity = await computeConsentValidity(client, loaded.row.organization_id, loaded.departmentIds, input.signedAt)
    const evidenceOfOriginal = await service.from('consent_records').select('evidence_bucket, evidence_path').eq('id', params.id).single()
    if (evidenceOfOriginal.error) throw evidenceOfOriginal.error

    const newId = randomUUID()
    // Eine Ablösung korrigiert den Umfang eines bereits dokumentierten Papier- oder digitalen
    // Nachweises -- sie laedt kein neues Dokument hoch und uebernimmt deshalb evidence_bucket/-path
    // unveraendert von der abgeloesten Zeile.
    const insert = await service
      .from('consent_records')
      .insert({
        id: newId,
        organization_id: loaded.row.organization_id,
        directory_person_id: loaded.row.directory_person_id,
        pseudonymous_subject_ref: loaded.row.pseudonymous_subject_ref,
        scope: input.scope ?? (
          sameConsentScope(loaded.row.scope_structured as ConsentScope, input.scopeStructured)
            ? loaded.row.scope
            : describeConsentScope(input.scopeStructured).join(' ')
        ),
        scope_structured: input.scopeStructured,
        origin: loaded.row.origin,
        evidence_bucket: evidenceOfOriginal.data.evidence_bucket,
        evidence_path: evidenceOfOriginal.data.evidence_path,
        signed_at: input.signedAt,
        signer_name: input.signerName ?? null,
        signer_role: input.signerRole,
        guardian_confirmed: input.guardianConfirmed,
        valid_from: validity.validFrom,
        valid_until: validity.validUntil,
        created_by: request.auth!.userId,
      })
      .select(CONSENT_RECORD_SELECT)
      .single()
    if (insert.error) throw insert.error

    // Wie bei POST /v1/consents/:id/revoke: .is('superseded_by', null) macht die Verkettung atomar.
    // Trifft sie keine Zeile, hat eine parallele Anfrage bereits abgeloest oder widerrufen -- die
    // eben angelegte Zeile wird dann verworfen, statt zwei Nachfolgerinnen fuer dieselbe
    // Einwilligung zu erzeugen oder einen gleichzeitigen Widerruf zu ueberholen.
    const linkBack = await service
      .from('consent_records')
      .update({ superseded_by: newId })
      .eq('organization_id', loaded.row.organization_id)
      .eq('id', params.id)
      .is('superseded_by', null)
      .is('revoked_at', null)
      .select('id')
      .maybeSingle()
    if (linkBack.error) throw linkBack.error
    if (!linkBack.data) {
      await service.from('consent_records').delete().eq('id', newId)
      return reply.code(409).send({ error: 'already_superseded', correlationId: request.id })
    }
    await recordAuditEvent(request, { organizationId: loaded.row.organization_id, action: 'consent.superseded', entityType: 'consent_records', entityId: newId, metadata: { supersedes: params.id } })
    // Die neue Einwilligung kann Fotos ausschliessen. Gilt sie erst spaeter, zaehlt auch, was sie dann erlaubt.
    await purgeCardPhotosAfterRevocation(service, request.log, loaded.row, new Date(validity.validFrom))
    return reply.code(201).send(mapConsentRecordRow(insert.data as ConsentRecordRow, new Date()))
  })
}
