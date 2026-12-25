import { createTeamMatchStrategy, ExternalTeamSchema, teamDomainAdapter, type ExternalTeam, type TeamDepartmentResolver, type TeamLocal } from '@vereinsfunk/club-schedule'
import { planSync } from '@vereinsfunk/integrations'
import type { FastifyReply } from 'fastify'
import { addUniquePendingConflict, buildPendingConflicts, conflictFingerprint, finishSyncRun, handleAbortedSync, loadIgnoredFingerprints, normalizeStructureName, parseIncomingRows, type SyncDomainContext } from '../integrationSync.js'
import { fetchAllRows, isTeamNameTakenError } from '../../supabase.js'

export async function handleTeamsSync(ctx: SyncDomainContext): Promise<FastifyReply> {
  const { request, reply, service, organizationId, sourceDepartmentId, sourceId, sourceFieldMapping, sourceLossThresholdPercent, mode, domain, runId, idempotencyKey, rawRows } = ctx

  // Wie bei Personen (Paket 014): Mannschaften ohne Quelle (Duplikatvermeidung gegen von Hand
  // gepflegte Eintraege) plus bereits dieser Quelle zugeordnete Mannschaften. Anders als
  // directory_people (department_id dort "on delete set null", plus eine Umhaenge-Moeglichkeit
  // per PATCH) hat teams.department_id "on delete cascade" (Loeschen der Abteilung loescht das
  // Team mit, es entsteht keine Waise) und keinen Schreibpfad, der department_id nachtraeglich
  // aendert -- der 014-Review-Fund "eigene Quellzeile verschwindet aus dem naechsten existing"
  // wurde deshalb bewusst NICHT auf teams uebertragen; die Ausgangslage, die ihn ausloeste, gibt
  // es hier nicht.
  // fetchAllRows aus demselben Grund wie in handlePeopleSync: ohne Bloetterung haette PostgREST'
  // max_rows=1000 den Bestand still gekappt, planSync die fehlenden Mannschaften als neu bewertet
  // und der Insert waere bei jedem Lauf in teams_external_unique gelaufen.
  const existingRows = await fetchAllRows<Record<string, unknown>>((from, to) => {
    let query = service
      .from('teams')
      .select('id, name, department_id, age_group, competition, archived_at, source_id, external_id, source_updated_at, updated_at')
      .eq('organization_id', organizationId)
      .or(`source_id.is.null,source_id.eq.${sourceId}`)
    if (sourceDepartmentId) query = query.eq('department_id', sourceDepartmentId)
    return query.order('id', { ascending: true }).range(from, to)
  })
  const existingLocals: TeamLocal[] = existingRows.map((row) => ({
    id: row.id as string, externalId: row.external_id as string | null, sourceId: row.source_id as string | null,
    name: row.name as string, departmentId: row.department_id as string, ageGroup: row.age_group as string | null,
    competition: row.competition as string | null, archivedAt: row.archived_at ? new Date(row.archived_at as string) : null,
    sourceUpdatedAt: row.source_updated_at ? new Date(row.source_updated_at as string) : null,
    updatedAt: new Date(row.updated_at as string),
  }))

  // Dieselbe Abteilungs-Scope-Einschraenkung wie bei Personen (Fund aus 014): eine
  // abteilungsgebundene Quelle loest Abteilungsnamen nur innerhalb der eigenen Abteilung auf.
  const departmentRows = sourceDepartmentId
    ? await service.from('departments').select('id, name').eq('id', sourceDepartmentId)
    : await service.from('departments').select('id, name').eq('organization_id', organizationId).is('archived_at', null)
  if (departmentRows.error) throw departmentRows.error
  const departmentIdByName = new Map(departmentRows.data.map((row) => [normalizeStructureName(row.name as string), row.id as string]))
  const resolver: TeamDepartmentResolver = { resolveDepartmentId: (name) => departmentIdByName.get(normalizeStructureName(name)) }

  const { incoming, invalid, invalidRecords } = parseIncomingRows<ExternalTeam>({
    rawRows, fieldMapping: sourceFieldMapping, normalize: teamDomainAdapter.normalize, schema: ExternalTeamSchema,
    labelOf: (normalized, rowIndex) => (typeof normalized.name === 'string' ? normalized.name : `Zeile ${rowIndex}`),
  })

  const match = createTeamMatchStrategy(resolver)
  const plan = planSync({ existing: existingLocals, incoming, invalid, match, policy: { lossThresholdPercent: sourceLossThresholdPercent } })
  if (plan.aborted) {
    return reply.code(200).send(await handleAbortedSync({ service, request, runId, sourceId, idempotencyKey }))
  }

  const ignoredFingerprints = await loadIgnoredFingerprints(service, sourceId)
  const pendingConflicts = buildPendingConflicts({ plan, sourceId, domain, identityOf: match.identityOf, invalidRecords, ignoredFingerprints })

  // Ein neu anzulegendes/zu aktualisierendes Team ohne aufloesbare Abteilung UND ohne
  // abteilungsgebundene Quelle haette keinen department_id-Wert -- die Spalte ist not null. Statt
  // eines ungefangenen DB-Fehlers wird das ein Konflikt (dieselbe Vorsicht wie bei Personen ohne
  // Elternkontakt in Paket 014).
  const applicableCreated: ExternalTeam[] = []
  for (const entity of plan.created) {
    const resolvedDepartmentId = (match.fieldsOf(entity) as { departmentId: string | null }).departmentId ?? sourceDepartmentId
    if (!resolvedDepartmentId) {
      addUniquePendingConflict(pendingConflicts, {
        kind: 'invalid_record', label: entity.name, field: 'departmentId', externalId: entity.externalId ?? null, localId: null,
        currentValue: null, incomingValue: 'keine Abteilung zuordenbar',
        fingerprint: conflictFingerprint([sourceId, domain, 'invalid_record', 'departmentId', entity.externalId ?? entity.name]),
      })
      continue
    }
    applicableCreated.push(entity)
  }

  // Zwei aktive Mannschaften einer Abteilung duerfen nicht denselben URL-Namen tragen
  // (teams_active_url_slug_unique, ADR-014). Eine Kollision bricht den Lauf nicht ab, sondern
  // wird fuer genau diese Zeile ein invalid_record-Konflikt auf dem Namen; die uebrigen Zeilen
  // werden geschrieben.
  const nameCollision = (name: string, externalId: string | null | undefined) => addUniquePendingConflict(pendingConflicts, {
    kind: 'invalid_record', label: name, field: 'name', externalId: externalId ?? null, localId: null,
    currentValue: null, incomingValue: 'Name kollidiert mit einer bestehenden Mannschaft',
    fingerprint: conflictFingerprint([sourceId, domain, 'invalid_record', 'name', externalId ?? name]),
  })

  let createdCount = applicableCreated.length
  let updatedCount = plan.updated.length
  if (mode === 'apply') {
    // Stilllegen zuerst: ein ersetztes Team gibt seinen Namen im selben Lauf frei, bevor ein neues
    // oder umbenanntes Team ihn belegt.
    for (const retired of plan.retired) {
      const result = await service.from('teams').update({ archived_at: new Date().toISOString() }).eq('id', retired.id).is('archived_at', null)
      if (result.error) throw result.error
    }
    for (const update of plan.updated) {
      const resolved = match.fieldsOf(update.external) as { departmentId: string | null }
      const result = await service
        .from('teams')
        .update({
          name: update.external.name, department_id: resolved.departmentId ?? update.local.departmentId,
          age_group: update.external.ageGroup ?? update.local.ageGroup, competition: update.external.competition ?? update.local.competition,
          source_updated_at: update.external.sourceUpdatedAt ?? update.local.sourceUpdatedAt?.toISOString() ?? null,
        })
        .eq('id', update.local.id)
      if (isTeamNameTakenError(result.error)) {
        nameCollision(update.external.name, update.external.externalId)
        updatedCount -= 1
        continue
      }
      if (result.error) throw result.error
    }
    if (applicableCreated.length > 0) {
      const insertRows = applicableCreated.map((entity) => {
        const resolved = match.fieldsOf(entity) as { departmentId: string | null }
        return {
          organization_id: organizationId, department_id: resolved.departmentId ?? sourceDepartmentId, name: entity.name,
          age_group: entity.ageGroup ?? null, competition: entity.competition ?? null,
          source_id: sourceId, external_id: entity.externalId ?? null, source_updated_at: entity.sourceUpdatedAt ?? null,
        }
      })
      const insert = await service.from('teams').insert(insertRows)
      if (isTeamNameTakenError(insert.error)) {
        // Der Batch ist atomar und hat nichts geschrieben: jede Zeile einzeln, damit nur die
        // kollidierende scheitert.
        for (const row of insertRows) {
          const single = await service.from('teams').insert(row)
          if (isTeamNameTakenError(single.error)) {
            nameCollision(row.name, row.external_id)
            createdCount -= 1
          } else if (single.error) throw single.error
        }
      } else if (insert.error) throw insert.error
    }
  }

  return reply.code(200).send(await finishSyncRun({
    service, request, runId, organizationId, sourceId, domain, mode, idempotencyKey,
    createdCount, updatedCount, retiredCount: plan.retired.length,
    skippedCount: plan.skipped.length, pendingConflicts,
  }))
}

