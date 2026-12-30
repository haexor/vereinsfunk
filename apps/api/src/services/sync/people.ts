import { createPeopleMatchStrategy, deriveIsMinor, peopleDomainAdapter, PersonExternalSchema, type DepartmentResolver, type DirectoryPersonLocal, type PersonExternal } from '@vereinsfunk/member-directory'
import { planSync } from '@vereinsfunk/integrations'
import type { FastifyReply } from 'fastify'
import { buildPendingConflicts, finishSyncRun, handleAbortedSync, loadIgnoredFingerprints, normalizeStructureName, parseIncomingRows, type SyncDomainContext } from '../integrationSync.js'
import { resolvePersonScope } from '../integrationSync.js'
import { fetchAllRows } from '../../supabase.js'
import { createLocalGroupChooser, writeSourceAssignment, type SyncedAssignment } from './assignments.js'

// Personen (Paket 014) -- dieselbe Form wie die drei Domaenen oben. Bis zur Zerlegung stand dieser
// Ablauf direkt im Routen-Handler und trug eine eigene, wortgleiche Kopie von
// loadIgnoredFingerprints/buildPendingConflicts; die Vereinheitlichung ist der eigentliche Grund,
// warum es diese Datei gibt.
// Ohne organizationTimezone: Personen tragen keinen Zeitpunkt, den eine Quelle in der
// Vereinszeitzone aufloesen muesste (anders als Spiele/Veranstaltungen). Der Aufrufer spart sich
// dadurch denselben Abruf, den er vor der Zerlegung ebenfalls nur fuer die drei anderen Bereiche
// gemacht hat.
export type PeopleSyncContext = Omit<SyncDomainContext, 'organizationTimezone'>

export async function handlePeopleSync(ctx: PeopleSyncContext): Promise<FastifyReply> {
  const { request, reply, service, organizationId, sourceDepartmentId, sourceId, sourceFieldMapping, sourceLossThresholdPercent, mode, domain, runId, idempotencyKey, rawRows } = ctx
  const referenceYear = new Date().getFullYear()
  const assignmentsOf = (row: Record<string, unknown>) => (row.assignments as SyncedAssignment[] | null | undefined) ?? []

  // Zustaendigkeitsbereich dieser Quelle: Personen ohne Quelle (fuer den unscharfen Abgleich
  // gegen von Hand gepflegte Eintraege) plus Personen, die bereits DIESER Quelle zugeordnet sind.
  // Personen einer anderen Quelle bleiben aussen vor, damit ein Lauf nicht die Zustaendigkeit
  // einer fremden Quelle stilllegt.
  // Die Abteilungsgrenze einer abteilungsgebundenen Quelle gilt nur fuer FREMDE Datensaetze
  // (source_id null, reiner Abgleichskandidat). Eigene Datensaetze gehoeren immer dazu, egal wo
  // sie inzwischen liegen: eine geloeschte Abteilung setzt department_id auf null, und eine
  // manuelle Umhaengung verschiebt die Person -- in beiden Faellen faende der naechste Lauf sie
  // sonst nicht mehr, legte sie erneut an und liefe in den Unique-Index auf
  // (organization_id, source_id, external_id).
  // fetchAllRows: ohne Bloetterung haette PostgREST' max_rows=1000 die Bestandsliste bei vielen
  // Personen still gekappt -- planSync haette die fehlenden dann als neu bewertet und waere beim
  // Insert in den Unique-Index auf (organization_id, source_id, external_id) gelaufen.
  const existingRows = await fetchAllRows<Record<string, unknown>>((from, to) =>
    service
      .from('directory_people')
      .select('id, first_name, last_name, birth_year, email, status, source_id, external_id, source_updated_at, updated_at, assignments:directory_person_assignments(department_id, team_id, source_id)')
      .eq('organization_id', organizationId)
      .or(`source_id.is.null,source_id.eq.${sourceId}`)
      .order('id', { ascending: true })
      .range(from, to),
  )
  const toLocals = (rows: typeof existingRows, groupOf: ReturnType<typeof createLocalGroupChooser>): DirectoryPersonLocal[] => rows.map((row) => ({
    id: row.id as string,
    externalId: row.external_id as string | null,
    sourceId: row.source_id as string | null,
    firstName: row.first_name as string,
    lastName: row.last_name as string,
    birthYear: row.birth_year as number | null,
    email: row.email as string | null,
    ...groupOf(row as never, assignmentsOf(row)),
    status: row.status as DirectoryPersonLocal['status'],
    sourceUpdatedAt: row.source_updated_at ? new Date(row.source_updated_at as string) : null,
    updatedAt: new Date(row.updated_at as string),
  }))

  // Eine abteilungsgebundene Quelle darf ausschliesslich in ihre eigene Abteilung schreiben --
  // sonst koennte eine Spalte der Importdatei (z. B. "Handball" in einer Fussball-Quelle) eine
  // Person in eine Abteilung verschieben, in der der verwaltende department_admin gar kein
  // integration.manage/directory.read hat (beim adversarialen Review gefunden). Der
  // Abteilungsname aus der Datei zaehlt bei einer abteilungsgebundenen Quelle deshalb nur noch
  // als Bestaetigung/Mannschaftshinweis, nie als Ziel fuer eine ANDERE Abteilung; jeder
  // abweichende Name wird zur unknown_structure-Konfliktzeile statt stillschweigend uebernommen
  // zu werden.
  // Archivierte Struktur ist kein Ziel: ihr Name darf wieder vergeben sein (teams_active_url_slug_unique).
  const [departmentRows, teamRows] = await Promise.all([
    sourceDepartmentId
      ? service.from('departments').select('id, name').eq('id', sourceDepartmentId)
      : service.from('departments').select('id, name').eq('organization_id', organizationId).is('archived_at', null),
    sourceDepartmentId
      ? service.from('teams').select('id, name, department_id').eq('department_id', sourceDepartmentId).is('archived_at', null)
      : service.from('teams').select('id, name, department_id').eq('organization_id', organizationId).is('archived_at', null),
  ])
  if (departmentRows.error) throw departmentRows.error
  if (teamRows.error) throw teamRows.error
  const departmentIdByName = new Map(departmentRows.data.map((row) => [normalizeStructureName(row.name as string), row.id as string]))
  const teamIdByName = new Map(teamRows.data.map((row) => [`${row.department_id}:${normalizeStructureName(row.name as string)}`, row.id as string]))
  const resolver: DepartmentResolver = {
    resolveDepartmentId: (name) => departmentIdByName.get(normalizeStructureName(name)),
    resolveTeamId: (departmentId, name) => teamIdByName.get(`${departmentId}:${normalizeStructureName(name)}`),
    defaultDepartmentId: sourceDepartmentId ?? undefined,
  }

  const parsedRows = parseIncomingRows<PersonExternal>({
    rawRows, fieldMapping: sourceFieldMapping, normalize: peopleDomainAdapter.normalize, schema: PersonExternalSchema,
    labelOf: (normalized, rowIndex) =>
      [normalized.firstName, normalized.lastName].filter((value) => typeof value === 'string').join(' ').trim() || `Zeile ${rowIndex}`,
  })
  const invalidRecords = parsedRows.invalidRecords
  const invalid = parsedRows.invalid
  const incoming = parsedRows.incoming
  const groupOf = createLocalGroupChooser(incoming, sourceId, (entity) => resolvePersonScope(entity, resolver))
  // Die Abteilungsgrenze gilt nur fuer fremde Datensaetze (von Hand angelegte als Abgleichskandidaten).
  const inReach = existingRows.filter((row) => !sourceDepartmentId || row.source_id !== null || assignmentsOf(row).some((assignment) => assignment.department_id === sourceDepartmentId))
  const existingLocals = toLocals(inReach, groupOf)

  const match = createPeopleMatchStrategy(resolver)
  const plan = planSync({
    existing: existingLocals,
    incoming,
    invalid,
    match,
    policy: { lossThresholdPercent: sourceLossThresholdPercent },
  })

  if (plan.aborted) {
    return reply.code(200).send(await handleAbortedSync({ service, request, runId, sourceId, idempotencyKey }))
  }

  const ignoredFingerprints = await loadIgnoredFingerprints(service, sourceId)
  const pendingConflicts = buildPendingConflicts({
    plan, sourceId, domain, identityOf: match.identityOf, invalidRecords, ignoredFingerprints,
  })

  if (mode === 'apply') {
    if (plan.created.length > 0) {
      const insertRows = plan.created.map((entity) => {
        const isMinor = entity.birthYear !== undefined ? deriveIsMinor(entity.birthYear, referenceYear) : false
        return {
          organization_id: organizationId,
          first_name: entity.firstName, last_name: entity.lastName, birth_year: entity.birthYear ?? null,
          is_minor: isMinor, status: entity.status ?? 'active', joined_at: entity.joinedAt ?? null, left_at: entity.leftAt ?? null,
          email: entity.email ?? null,
          source_id: sourceId, external_id: entity.externalId ?? null, source_updated_at: entity.sourceUpdatedAt ?? null,
        }
      })
      // Zeilenweise: Die Zuordnung braucht die neue Id, und die Reihenfolge einer Sammelantwort ist nicht zugesagt.
      for (const [index, row] of insertRows.entries()) {
        const insert = await service.from('directory_people').insert(row).select('id').single()
        if (insert.error) throw insert.error
        const resolved = resolvePersonScope(plan.created[index]!, resolver)
        const departmentId = resolved.departmentId ?? sourceDepartmentId
        if (departmentId) await writeSourceAssignment(service, { organizationId, personId: insert.data.id as string, sourceId, departmentId, teamId: resolved.teamId ?? null })
      }
    }
    for (const update of plan.updated) {
      const resolved = resolvePersonScope(update.external, resolver)
      // Durchgaengig `?? lokal`: ein Feld, das die Quelle nicht liefert, bleibt stehen. Fuer
      // birth_year stand hier `?? null` -- eine Importdatei ohne Geburtsjahrspalte leerte damit
      // jedes bereits gepflegte Geburtsjahr und entzog der Minderjaehrigkeitspruefung ihre
      // Grundlage (dieselbe Regel setzt MatchStrategy.fieldsOf fuer die Aenderungserkennung um).
      const patch: Record<string, unknown> = {
        first_name: update.external.firstName, last_name: update.external.lastName,
        birth_year: update.external.birthYear ?? update.local.birthYear,
        email: update.external.email ?? update.local.email,
        status: update.external.status ?? update.local.status,
        source_updated_at: update.external.sourceUpdatedAt ?? update.local.sourceUpdatedAt?.toISOString() ?? null,
      }
      if (update.external.birthYear !== undefined) patch.is_minor = deriveIsMinor(update.external.birthYear, referenceYear)
      // Das Austrittsdatum war gemappt und geprueft, aber nie geschrieben; left_at entscheidet u. a.
      // ueber die Gueltigkeit von Foto-Einwilligungen (authz.playerboard_photo_consent_valid).
      if (update.external.leftAt !== undefined) patch.left_at = update.external.leftAt
      const result = await service.from('directory_people').update(patch).eq('id', update.local.id)
      if (result.error) throw result.error
      const moved = resolved.departmentId !== undefined
        && (resolved.departmentId !== update.local.departmentId || (resolved.teamId !== undefined && resolved.teamId !== update.local.teamId))
      if (moved) await writeSourceAssignment(service, { organizationId, personId: update.local.id, sourceId, departmentId: resolved.departmentId!, teamId: resolved.teamId ?? null })
    }
    for (const retired of plan.retired) {
      const result = await service.from('directory_people').update({ status: 'left' }).eq('id', retired.id)
      if (result.error) throw result.error
      const backfillLeftAt = await service.from('directory_people').update({ left_at: new Date().toISOString().slice(0, 10) }).eq('id', retired.id).is('left_at', null)
      if (backfillLeftAt.error) throw backfillLeftAt.error
    }
  }

  return reply.code(200).send(await finishSyncRun({
    service, request, runId, organizationId, sourceId, domain, mode, idempotencyKey,
    createdCount: plan.created.length, updatedCount: plan.updated.length, retiredCount: plan.retired.length,
    skippedCount: plan.skipped.length, pendingConflicts,
  }))
}
