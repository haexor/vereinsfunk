import { OAuthPlatformSchema, PublicationExecuteResultSchema } from '@vereinsfunk/contracts'
import type { ApiEnvironment } from '@vereinsfunk/config'
import { MetaPublishError } from '@vereinsfunk/publishing'
import type { Platform, PublicationInput, PublicationMedia, SocialPublisher, ValidationResult } from '@vereinsfunk/publishing'
import { byteaToBuffer } from '@vereinsfunk/secrets'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { FastifyBaseLogger } from 'fastify'
import { createHash, randomBytes } from 'node:crypto'
import type { AuditEvent } from '../routes/shared.js'
import { createSecretBoxFromEnvironment } from '../secretBox.js'
import { computeMediaGateBlockersForPostVersion, HARD_PUBLISH_BLOCKERS } from './mediaGate.js'
import { resolveScopedEffectiveConfig } from './policyRules.js'

export interface PublicationTarget {
  publication: {
    id: string; organization_id: string; post_version_id: string; social_connection_id: string
    platform: string; status: string; scheduled_for: string | null; idempotency_key: string
  }
  version: { id: string; post_id: string; caption: string }
  post: { id: string; department_id: string | null; team_id: string | null }
}

/** Veroeffentlichung mit Fassung und Beitrag, mit den Rechten des uebergebenen Clients; sonst null. */
export async function loadPublicationTarget(client: SupabaseClient, publicationId: string): Promise<PublicationTarget | null> {
  const publication = await client
    .from('publications')
    .select('id, organization_id, post_version_id, social_connection_id, platform, status, scheduled_for, idempotency_key')
    .eq('id', publicationId)
    .maybeSingle()
  if (publication.error) throw publication.error
  if (!publication.data) return null
  const version = await client.from('post_versions').select('id, post_id, caption').eq('id', publication.data.post_version_id as string).maybeSingle()
  if (version.error) throw version.error
  if (!version.data) return null
  const post = await client.from('posts').select('id, department_id, team_id').eq('id', version.data.post_id as string).maybeSingle()
  if (post.error) throw post.error
  if (!post.data) return null
  return { publication: publication.data, version: version.data, post: post.data } as PublicationTarget
}

export interface PublicationExecutionContext {
  environment: ApiEnvironment
  service: SupabaseClient
  createPublisherForConnection(platform: Platform, accessToken: string, externalAccountId: string): Promise<SocialPublisher>
  // Wer handelt, weiss nur der Aufrufer: eine Person oder der Worker.
  recordAudit(event: AuditEvent): Promise<void>
  log: FastifyBaseLogger
  correlationId: string
}

/** Antwort der Route; body.error nennt den Grund einer Absage. */
export interface PublicationOutcome { statusCode: number; body: Record<string, unknown> }

/**
 * Fuehrt eine faellige Veroeffentlichung aus: fuer eine Person (POST /v1/publications/:id/execute) und
 * fuer den Worker (POST /v1/internal/publications/:id/execute). Der Aufrufer hat Berechtigung und
 * Not-Aus geprueft. claim_publication_for_execution verhindert, dass zwei Aufrufe zweimal senden.
 */
export async function executePublication(
  { environment, service, createPublisherForConnection, recordAudit, log, correlationId }: PublicationExecutionContext,
  { publication, version, post }: PublicationTarget,
): Promise<PublicationOutcome> {
  const scheduledFor = publication.scheduled_for
  if (scheduledFor !== null && new Date(scheduledFor).getTime() > Date.now()) {
    return { statusCode: 409, body: { error: 'not_due_yet' } }
  }

  // Paket 002: schedule_publication (2026081107) hat denselben konservativen Kern bereits beim
  // Einplanen durchgesetzt, aber Consent kann danach widerrufen worden sein (Pflichtszenario 5)
  // -- der Snapshot wird hier vor jedem externen I/O erneut geladen und geprueft.
  //
  // Bewusst der Service-Client, nicht der Nutzer-Client (gefunden im Code-Review): directory_people
  // ist per RLS nur mit 'directory.read' lesbar (2026080703), und die Organisationsrolle
  // social_manager -- der typische Veroeffentlichende -- hat genau dieses Recht NICHT. Ueber den
  // Nutzer-Client kaeme die Verzeichnisperson leer zurueck, computeMediaGateBlockersForPostVersion
  // leitet daraus subjectIsMinor=false und personLeft=false ab und die Pruefung faellt still
  // offen -- ausgerechnet fuer die beiden Faelle, die zwischen Freigabe und Ausfuehrung neu
  // entstehen koennen (Minderjaehrige ohne bestaetigte Einwilligung, ausgetretene Person bei
  // consentExpiresOnLeave). requirePermission oben hat den Aufrufer bereits autorisiert, und nach
  // aussen geht nur die Liste der Blocker-Namen, keine Verzeichnisdaten -- dasselbe Muster wie das
  // Lesen von social_connection_secrets ueber den Service-Client.
  const departmentId = post.department_id
  const config = await resolveScopedEffectiveConfig(service, publication.organization_id, departmentId, post.team_id)
  const gateBlockers = await computeMediaGateBlockersForPostVersion(service, version.id, departmentId, { consentExpiresOnLeave: config.policies.consentExpiresOnLeave })
  const hardBlockers = gateBlockers.filter((blocker) => HARD_PUBLISH_BLOCKERS.includes(blocker))
  if (hardBlockers.length > 0) {
    return { statusCode: 409, body: { error: 'media_gate_blocked', blockers: hardBlockers } }
  }

  // Dieselbe Compare-and-Set-Lehre wie bei consent_records' superseded_by (Paket 015): trifft das
  // update keine Zeile, hat ein gleichzeitiger Aufruf bereits gewonnen -- kein automatischer
  // Retry hier, ein fehlgeschlagener/bereits laufender Versuch braucht eine bewusste
  // Neuveroeffentlichung (aus Scope, siehe plans/025).
  //
  // Paket 051: der Claim laeuft als RPC unter demselben Advisory-Lock wie das Abschalten eines
  // Moduls (set_scope_enabled_modules) und prueft dort erneut, ob social_media fuer den Beitrag
  // noch aktiv ist. Ist es inzwischen aus, ist die Veroeffentlichung abgebrochen (cancelled,
  // Versuch mit error_class module_disabled) und wird nicht erneut versucht.
  const claim = await service.rpc('claim_publication_for_execution', { target_publication_id: publication.id })
  if (claim.error) throw claim.error
  if (claim.data === 'not_found') return { statusCode: 404, body: { error: 'not_found' } }
  if (claim.data === 'module_disabled') return { statusCode: 403, body: { error: 'module_disabled', module: 'social_media' } }
  // Neue Fassung oder invalidierte Freigabe seit dem Einplanen: die Einplanung ist damit storniert.
  // channel_not_allowed: Der Kanal wurde seitdem getrennt oder entzogen, die Einplanung gilt als gescheitert.
  // not_due_yet: Die Zeit wurde nach dem Laden oben verschoben.
  if (['approval_invalidated', 'version_not_current', 'channel_not_allowed', 'not_due_yet'].includes(claim.data as string)) return { statusCode: 409, body: { error: claim.data } }
  if (claim.data !== 'claimed') return { statusCode: 409, body: { error: 'invalid_status' } }

  // Nach dem CAS ist die Zeile beansprucht -- jeder Abbruch vor publisher.publish() muss sie
  // wieder freigeben, sonst haengt sie dauerhaft in 'uploading' und ist per CAS nie wieder
  // erreichbar (Code-Review zu PR #25).
  const releaseClaim = async (): Promise<void> => {
    const release = await service.from('publications').update({ status: 'queued' }).eq('id', publication.id).eq('status', 'uploading')
    if (release.error) log.error({ err: release.error, correlationId }, 'publication claim release failed')
  }
  // Jeder erzeugte Grant bliebe sonst die volle TTL abrufbar, auch nach einem laengst
  // abgeschlossenen Veroeffentlichungsversuch -- Medien sind per Vorgabe standardmaessig privat
  // (Code-Review zu PR #25, plans/025 Abschnitt 2).
  const revokeGrants = async (): Promise<void> => {
    const revoke = await service.from('publication_media_grants').update({ revoked_at: new Date().toISOString() }).eq('publication_id', publication.id).is('revoked_at', null)
    if (revoke.error) log.error({ err: revoke.error, correlationId }, 'publication_media_grants revoke failed')
  }
  // Der Stand des Beitrags folgt aus allen Kanaelen seiner aktuellen Fassung.
  const settlePost = async (): Promise<void> => {
    const settled = await service.rpc('settle_post_publications', { target_post_id: post.id })
    if (settled.error) log.error({ err: settled.error, correlationId, publicationId: publication.id }, 'post status update failed after publish attempt')
  }

  let publicationInput: PublicationInput
  let publisher: SocialPublisher
  let validation: ValidationResult
  let nextAttemptNumber: number
  try {
    const connection = await service.from('social_connections').select('external_account_id').eq('id', publication.social_connection_id).maybeSingle()
    if (connection.error) throw connection.error
    if (!connection.data) { await releaseClaim(); return { statusCode: 404, body: { error: 'not_found' } } }
    const secretRow = await service.from('social_connection_secrets').select('token_ciphertext, token_key_version').eq('social_connection_id', publication.social_connection_id).maybeSingle()
    if (secretRow.error) throw secretRow.error
    if (!secretRow.data) { await releaseClaim(); return { statusCode: 404, body: { error: 'not_found' } } }
    const accessToken = createSecretBoxFromEnvironment(environment).open(
      byteaToBuffer(secretRow.data.token_ciphertext as string), secretRow.data.token_key_version as string, publication.social_connection_id,
    )

    // Ohne die Upload-/Freigabepipeline (Plaene 002/003) hat jede aus Plan 025 entstehende
    // post_version keine post_media-Zeilen -- media bleibt dann []. Nur Instagram lehnt das in
    // validate() unten unconditional ab (technische Plattformgrenze); Facebook/Twitter/LinkedIn
    // erlauben seit Paket 045 einen Text-only-Beitrag (FakePublisher/MetaPublisher, packages/publishing).
    const mediaRows = await service.from('post_media').select('position, media_derivative_id').eq('post_version_id', version.id).order('position')
    if (mediaRows.error) throw mediaRows.error
    // Ohne diese Basis-URL entstuende eine unbrauchbare Grant-URL (`undefined/v1/media-grants/...`);
    // FakePublisher.validate() prueft grantUrl nicht, der Fehler bliebe sonst bis zum echten
    // Provider unsichtbar (Code-Review zu PR #25).
    if (mediaRows.data.length > 0 && !environment.API_PUBLIC_BASE_URL) {
      await releaseClaim()
      return { statusCode: 503, body: { error: 'api_public_base_url_not_configured' } }
    }
    // Vorab in einer Abfrage laden statt je Zeile: ein Karussell mit zehn Bildern erzeugte sonst
    // zehn sequentielle media_derivatives-Abfragen im Anfrage-Thread (Nitpick im Code-Review
    // dieses Pakets). Die Grants sammeln wir ebenso und schreiben sie als ein Batch-Insert.
    const derivativeIds = mediaRows.data.map((row) => row.media_derivative_id as string)
    const derivativeRows = derivativeIds.length > 0
      ? await service.from('media_derivatives').select('id, sha256, mime_type, status').in('id', derivativeIds)
      : { data: [] as { id: string; sha256: string; mime_type: string; status: string }[], error: null as null }
    if (derivativeRows.error) throw derivativeRows.error
    const derivativeById = new Map(derivativeRows.data.map((row) => [row.id as string, row]))

    const media: PublicationMedia[] = []
    const grantRows: { organization_id: string; media_derivative_id: string; publication_id: string; token_hash: string; expires_at: string }[] = []
    for (const row of mediaRows.data) {
      const derivative = derivativeById.get(row.media_derivative_id as string)
      if (!derivative || derivative.status !== 'ready') continue
      const token = randomBytes(32).toString('base64url')
      grantRows.push({
        organization_id: publication.organization_id, media_derivative_id: derivative.id, publication_id: publication.id,
        token_hash: createHash('sha256').update(token).digest('hex'), expires_at: new Date(Date.now() + 15 * 60_000).toISOString(),
      })
      media.push({
        derivativeId: derivative.id as string, sha256: derivative.sha256 as string, mimeType: derivative.mime_type as string,
        grantUrl: `${environment.API_PUBLIC_BASE_URL}/v1/media-grants/${token}`, role: row.position === 0 ? 'primary' : 'slide',
      })
    }
    if (grantRows.length > 0) {
      const grantInsert = await service.from('publication_media_grants').insert(grantRows)
      if (grantInsert.error) throw grantInsert.error
    }

    publicationInput = {
      publicationId: publication.id, postVersionId: version.id, socialConnectionId: publication.social_connection_id,
      platform: OAuthPlatformSchema.parse(publication.platform) as Platform, caption: version.caption, media,
      idempotencyKey: publication.idempotency_key,
    }
    publisher = await createPublisherForConnection(publicationInput.platform, accessToken, connection.data.external_account_id as string)
    validation = await publisher.validate(publicationInput)

    // unique(publication_id, attempt_number) auf publication_attempts -- ein hartkodierter Wert 1
    // wuerde jeden erneuten Versuch derselben Publication an dieser Constraint scheitern lassen
    // (Code-Review zu PR #25).
    const previousAttempt = await service.from('publication_attempts').select('attempt_number').eq('publication_id', publication.id).order('attempt_number', { ascending: false }).limit(1).maybeSingle()
    if (previousAttempt.error) throw previousAttempt.error
    nextAttemptNumber = ((previousAttempt.data?.attempt_number as number | undefined) ?? 0) + 1
  } catch (err) {
    await releaseClaim()
    await revokeGrants()
    throw err
  }

  if (!validation.valid) {
    await revokeGrants()
    const attemptInsert = await service.from('publication_attempts').insert({
      organization_id: publication.organization_id, publication_id: publication.id, attempt_number: nextAttemptNumber,
      status: 'failed', error_class: 'validation', response_summary: { errors: validation.errors },
    })
    if (attemptInsert.error) log.error({ err: attemptInsert.error, correlationId }, 'publication_attempts insert failed')
    const markFailed = await service.from('publications').update({ status: 'failed' }).eq('id', publication.id)
    if (markFailed.error) log.error({ err: markFailed.error, correlationId }, 'publications status update failed')
    await settlePost()
    return { statusCode: 422, body: { error: 'validation_failed', detail: validation.errors } }
  }

  try {
    const result = await publisher.publish(publicationInput)
    // Die externe Aktion ist bereits geschehen: bleibt dieses Update aus, haengt die Zeile dauerhaft
    // in 'uploading' (der Claim-CAS laesst sie nie wieder zu). Ein sofortiger zweiter Versuch
    // faengt kurze Aussetzer ab; scheitert auch er, nennt das Log die externalId zum Nachtragen.
    const markPublished = () => service.from('publications').update({ status: result.status, provider_publication_id: result.externalId }).eq('id', publication.id)
    let published = await markPublished()
    if (published.error) published = await markPublished()
    if (published.error) log.error({ err: published.error, correlationId, publicationId: publication.id, externalId: result.externalId }, 'publications status update failed after publish')
    await settlePost()
    // Auch ein geglueckter Mehrfoto-Ablauf hat mehr erzeugt als die eine externalId: die
    // Facebook-Fotos bleiben eigene, adressierbare Objekte auf der Seite, und die
    // Instagram-Container sind der einzige Beleg, wie der Beitrag zusammengesetzt wurde. Ohne sie
    // im Versuchsdatensatz waere nur das Endergebnis auditiert, nicht die ausgefuehrten Schritte
    // (.spaex/constitution.md: "Externe Aktionen sind idempotent und werden auditiert"). Einstufige Publishes
    // liefern completedSteps nicht -- dort ist die externalId schon der ganze Ablauf.
    const publishedSteps = result.completedSteps ?? []
    const attemptInsert = await service.from('publication_attempts').insert({
      organization_id: publication.organization_id, publication_id: publication.id, attempt_number: nextAttemptNumber,
      status: result.status, provider_container_id: result.externalId,
      response_summary: { ...(result.permalink ? { permalink: result.permalink } : {}), ...(publishedSteps.length > 0 ? { completedSteps: publishedSteps } : {}) },
    })
    if (attemptInsert.error) log.error({ err: attemptInsert.error, correlationId }, 'publication_attempts insert failed')
    await recordAudit({
      organizationId: publication.organization_id, action: 'post.published', entityType: 'publications', entityId: publication.id,
      metadata: {
        platform: publicationInput.platform, status: result.status,
        ...(publishedSteps.length > 0 ? { completedExternalIds: publishedSteps.map((step) => step.externalId) } : {}),
      },
    })
    await revokeGrants()
    return { statusCode: 200, body: PublicationExecuteResultSchema.parse({ id: publication.id, status: result.status, externalId: result.externalId, permalink: result.permalink }) }
  } catch (err) {
    // Klassifikation nach Plan 004: MetaPublisher kodiert den HTTP-Status im Fehlertext
    // ("... (404)"), da SocialPublisher.publish() keinen strukturierten Fehler liefert -- ein
    // 4xx vom Provider ist nicht retry-faehig (falsche Eingabe/Berechtigung), 5xx/Netzwerk schon,
    // ein nicht einordbarer Fehler bleibt unbekannt. Dokumentierte Grenze: haengt am
    // Nachrichtenformat von MetaPublisher, kein strukturierter Fehlertyp ueber SocialPublisher
    // (siehe plans/025, Abschnitt "Umsetzung: Ergebnis und Abweichungen vom Plan").
    const httpStatus = err instanceof Error ? /\((\d{3})\)/.exec(err.message)?.[1] : undefined
    // Der Mehrfoto-Fluss (Plan 047, PR 2) macht N+2 Graph-Aufrufe statt einem. Scheitert einer
    // davon, existieren die Objekte der Schritte davor trotzdem bei Meta -- ihre IDs stehen nur
    // in diesem Fehler und waeren danach unwiederbringlich weg. Sie gehoeren in den
    // Versuchsdatensatz, sonst ist nach einem Abbruch nicht mehr feststellbar, was drueben liegt
    // (.spaex/constitution.md: "Externe Aktionen sind idempotent und werden auditiert"). Ein automatischer
    // Retry entsteht dadurch nicht -- der CAS oben laesst nur eine bewusste Neuveroeffentlichung zu.
    const completedSteps = err instanceof MetaPublishError ? err.completedSteps : []
    const classification: { errorClass: 'non_retryable' | 'retryable' | 'unknown'; status: 'failed' | 'action_required' } =
      (err instanceof MetaPublishError && err.nothingPublished) || (httpStatus && Number(httpStatus) >= 400 && Number(httpStatus) < 500) ? { errorClass: 'non_retryable', status: 'failed' }
      : httpStatus && Number(httpStatus) >= 500 ? { errorClass: 'retryable', status: 'action_required' }
      : { errorClass: 'unknown', status: 'action_required' }
    const markStatus = await service.from('publications').update({ status: classification.status }).eq('id', publication.id)
    if (markStatus.error) log.error({ err: markStatus.error, correlationId }, 'publications status update failed')
    await settlePost()
    const attemptInsert = await service.from('publication_attempts').insert({
      organization_id: publication.organization_id, publication_id: publication.id, attempt_number: nextAttemptNumber,
      status: 'failed', error_class: classification.errorClass,
      response_summary: { message: err instanceof Error ? err.message : 'unknown_error', ...(completedSteps.length > 0 ? { completedSteps } : {}) },
    })
    if (attemptInsert.error) log.error({ err: attemptInsert.error, correlationId }, 'publication_attempts insert failed')
    await recordAudit({
      organizationId: publication.organization_id,
      action: 'post.publish_failed',
      entityType: 'publications',
      entityId: publication.id,
      metadata: {
        platform: publicationInput.platform, outcome: classification.errorClass, status: classification.status,
        ...(completedSteps.length > 0 ? { completedExternalIds: completedSteps.map((step) => step.externalId) } : {}),
      },
    })
    await revokeGrants()
    return { statusCode: 502, body: { error: 'publish_failed' } }
  }
}
