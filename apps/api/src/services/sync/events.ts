import { clubEventDomainAdapter, createClubEventMatchStrategy, ExternalClubEventSchema, type ClubEventLocal, type ExternalClubEvent } from '@vereinsfunk/club-schedule'
import { planSync } from '@vereinsfunk/integrations'
import type { FastifyReply } from 'fastify'
import { addUniquePendingConflict, buildPendingConflicts, conflictFingerprint, finishSyncRun, handleAbortedSync, loadIgnoredFingerprints, parseIncomingRows, resolveScheduleDateTime, type SyncDomainContext } from '../integrationSync.js'
import { fetchAllRows } from '../../supabase.js'

export async function handleEventsSync(ctx: SyncDomainContext): Promise<FastifyReply> {
  const { request, reply, service, organizationId, sourceDepartmentId, sourceId, sourceFieldMapping, sourceLossThresholdPercent, mode, domain, runId, idempotencyKey, rawRows, organizationTimezone } = ctx

  // fetchAllRows aus demselben Grund wie in handlePeopleSync: ohne Bloetterung haette PostgREST'
  // max_rows=1000 den Bestand still gekappt, planSync die fehlenden Termine als neu bewertet und
  // der Insert waere bei jedem Lauf in club_events_external_unique gelaufen.
  const existingRows = await fetchAllRows<Record<string, unknown>>((from, to) => {
    let query = service
      .from('club_events')
      .select('id, external_id, recurrence_key, source_id, title, description, category, starts_at, ends_at, all_day, location_name, location_address, registration_url, status, source_updated_at, updated_at')
      .eq('organization_id', organizationId)
      .or(`source_id.is.null,source_id.eq.${sourceId}`)
    query = sourceDepartmentId ? query.eq('department_id', sourceDepartmentId) : query.is('department_id', null)
    return query.order('id', { ascending: true }).range(from, to)
  })
  const existingLocals: ClubEventLocal[] = existingRows.map((row) => ({
    id: row.id as string, externalId: row.external_id as string | null, recurrenceKey: row.recurrence_key as string | null,
    sourceId: row.source_id as string | null,
    title: row.title as string, description: row.description as string | null, category: row.category as string,
    startsAt: new Date(row.starts_at as string), endsAt: row.ends_at ? new Date(row.ends_at as string) : null,
    allDay: row.all_day as boolean, locationName: row.location_name as string | null, locationAddress: row.location_address as string | null,
    registrationUrl: row.registration_url as string | null, status: row.status as string,
    sourceUpdatedAt: row.source_updated_at ? new Date(row.source_updated_at as string) : null,
    updatedAt: new Date(row.updated_at as string),
  }))

  const { incoming, invalid, invalidRecords } = parseIncomingRows<ExternalClubEvent>({
    rawRows, fieldMapping: sourceFieldMapping, normalize: clubEventDomainAdapter.normalize, schema: ExternalClubEventSchema,
    labelOf: (normalized, rowIndex) => (typeof normalized.title === 'string' ? normalized.title : `Zeile ${rowIndex}`),
  })

  const match = createClubEventMatchStrategy({
    resolveDateTime: (rawValue, tzid) => resolveScheduleDateTime(rawValue, tzid, organizationTimezone),
    now: new Date(),
  })
  const plan = planSync({ existing: existingLocals, incoming, invalid, match, policy: { lossThresholdPercent: sourceLossThresholdPercent } })
  if (plan.aborted) {
    return reply.code(200).send(await handleAbortedSync({ service, request, runId, sourceId, idempotencyKey }))
  }

  const ignoredFingerprints = await loadIgnoredFingerprints(service, sourceId)
  const pendingConflicts = buildPendingConflicts({ plan, sourceId, domain, identityOf: match.identityOf, invalidRecords, ignoredFingerprints })

  // Eine Veranstaltung ohne aufloesbaren Start-Zeitpunkt (kaputtes Datumsformat) wuerde an der
  // not-null-Spalte starts_at scheitern, ein Ende vor dem Beginn am CHECK auf ends_at -- als Konflikt
  // behandeln statt ungefangen zu werfen.
  const applicableCreated: { entity: ExternalClubEvent; startsAt: string; endsAt: string | null }[] = []
  for (const entity of plan.created) {
    const start = resolveScheduleDateTime(entity.startsAt, entity.startsAtTzid, organizationTimezone)
    const end = entity.endsAt ? resolveScheduleDateTime(entity.endsAt, entity.endsAtTzid, organizationTimezone) : undefined
    const endInvalid = entity.endsAt !== undefined && (!end || (start !== undefined && end.iso < start.iso))
    if (!start || endInvalid) {
      const field = start ? 'endsAt' : 'startsAt'
      addUniquePendingConflict(pendingConflicts, {
        kind: 'invalid_record', label: entity.title, field, externalId: entity.externalId ?? null, localId: null,
        currentValue: null, incomingValue: entity[field] ?? null,
        fingerprint: conflictFingerprint([sourceId, domain, 'invalid_record', field, entity.externalId ?? entity.title]),
      })
      continue
    }
    applicableCreated.push({ entity, startsAt: start.iso, endsAt: end?.iso ?? null })
  }

  // Wie beim Anlegen (oben): ein nicht aufloesbares Datum wird schon hier, VOR dem apply-Zweig,
  // ein invalid_record-Konflikt. Vorher stand diese Pruefung innerhalb von if (mode === 'apply'),
  // die Vorschau meldete die Zeile deshalb faelschlich als aktualisierbar, und derselbe Lauf im
  // apply-Modus widersprach seiner eigenen Vorschau mit einem Konflikt.
  let appliedUpdatedCount = plan.updated.length
  const applicableUpdated: { update: (typeof plan.updated)[number]; startsAt: { iso: string; confirmed: boolean } | undefined; endsAt: { iso: string; confirmed: boolean } | undefined }[] = []
  for (const update of plan.updated) {
    let unresolvedDateField: 'startsAt' | 'endsAt' | undefined
    let startsAt: { iso: string; confirmed: boolean } | undefined
    let endsAt: { iso: string; confirmed: boolean } | undefined
    if (update.external.startsAt !== undefined) {
      const resolved = resolveScheduleDateTime(update.external.startsAt, update.external.startsAtTzid, organizationTimezone)
      if (resolved) startsAt = resolved
      else unresolvedDateField = 'startsAt'
    }
    if (!unresolvedDateField && update.external.endsAt !== undefined) {
      const resolved = resolveScheduleDateTime(update.external.endsAt, update.external.endsAtTzid, organizationTimezone)
      if (resolved) endsAt = resolved
      else unresolvedDateField = 'endsAt'
    }
    // Der CHECK vergleicht die Zeile nach dem Schreiben: was die Quelle nicht liefert, bleibt der Bestand.
    const nextStart = startsAt?.iso ?? update.local.startsAt.toISOString()
    const nextEnd = endsAt?.iso ?? update.local.endsAt?.toISOString()
    if (!unresolvedDateField && nextEnd !== undefined && nextEnd < nextStart) unresolvedDateField = 'endsAt'
    if (unresolvedDateField) {
      const incomingValue = unresolvedDateField === 'startsAt' ? update.external.startsAt : update.external.endsAt
      addUniquePendingConflict(pendingConflicts, {
        kind: 'invalid_record', label: update.local.title, field: unresolvedDateField,
        externalId: update.external.externalId ?? null, localId: update.local.id, currentValue: null,
        incomingValue: incomingValue ?? null,
        fingerprint: conflictFingerprint([sourceId, domain, 'invalid_record', unresolvedDateField, update.external.externalId ?? update.local.id]),
      })
      appliedUpdatedCount -= 1
      continue
    }
    applicableUpdated.push({ update, startsAt, endsAt })
  }

  if (mode === 'apply') {
    if (applicableCreated.length > 0) {
      const insertRows = applicableCreated.map(({ entity, startsAt, endsAt }) => {
        return {
          organization_id: organizationId, department_id: sourceDepartmentId,
          title: entity.title, description: entity.description ?? null, category: entity.category ?? 'other',
          starts_at: startsAt, ends_at: endsAt, all_day: entity.allDay ?? false,
          location_name: entity.locationName ?? null, location_address: entity.locationAddress ?? null,
          registration_url: entity.registrationUrl ?? null, status: entity.status ?? 'scheduled',
          source_id: sourceId, external_id: entity.externalId ?? null, recurrence_key: entity.recurrenceKey ?? null,
          source_updated_at: entity.sourceUpdatedAt ?? null,
        }
      })
      const insert = await service.from('club_events').insert(insertRows)
      if (insert.error) throw insert.error
    }
    for (const { update, startsAt, endsAt } of applicableUpdated) {
      const patch: Record<string, unknown> = {
        source_updated_at: update.external.sourceUpdatedAt ?? update.local.sourceUpdatedAt?.toISOString() ?? null,
      }
      if (update.external.title !== undefined) patch.title = update.external.title
      if (update.external.description !== undefined) patch.description = update.external.description
      if (update.external.category !== undefined) patch.category = update.external.category
      if (startsAt) patch.starts_at = startsAt.iso
      if (endsAt) patch.ends_at = endsAt.iso
      if (update.external.allDay !== undefined) patch.all_day = update.external.allDay
      if (update.external.locationName !== undefined) patch.location_name = update.external.locationName
      if (update.external.locationAddress !== undefined) patch.location_address = update.external.locationAddress
      if (update.external.registrationUrl !== undefined) patch.registration_url = update.external.registrationUrl
      if (update.external.status !== undefined) patch.status = update.external.status
      const result = await service.from('club_events').update(patch).eq('id', update.local.id)
      if (result.error) throw result.error
    }
    for (const retired of plan.retired) {
      const result = await service.from('club_events').update({ status: 'cancelled' }).eq('id', retired.id)
      if (result.error) throw result.error
    }
  }

  return reply.code(200).send(await finishSyncRun({
    service, request, runId, organizationId, sourceId, domain, mode, idempotencyKey,
    createdCount: applicableCreated.length, updatedCount: appliedUpdatedCount, retiredCount: plan.retired.length,
    skippedCount: plan.skipped.length, pendingConflicts,
  }))
}

