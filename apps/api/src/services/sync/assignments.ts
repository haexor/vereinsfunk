import type { PersonExternal } from '@vereinsfunk/member-directory'
import type { SupabaseClient } from '@supabase/supabase-js'

export interface SyncedAssignment { department_id: string; team_id: string | null; source_id: string | null }
export interface TargetGroup { departmentId?: string | undefined; teamId?: string | undefined }

const nameKey = (firstName: string, lastName: string, birthYear: number | null | undefined) =>
  [firstName.trim().toLowerCase(), lastName.trim().toLowerCase(), birthYear ?? ''].join('|')

const matches = (row: SyncedAssignment, target: TargetGroup) =>
  row.department_id === target.departmentId && (target.teamId === undefined || row.team_id === target.teamId)

/**
 * Welche Zuordnung der Abgleich mit der Quelle vergleicht (specs/010, research.md R3): die eigene der
 * Quelle, damit ein Wechsel sie ersetzt; ohne eigene die, die schon zur Zeile passt.
 */
export function createLocalGroupChooser(incoming: readonly PersonExternal[], sourceId: string, resolve: (entity: PersonExternal) => TargetGroup) {
  const byExternalId = new Map(incoming.flatMap((entity) => (entity.externalId ? [[entity.externalId, entity] as const] : [])))
  const byName = new Map(incoming.map((entity) => [nameKey(entity.firstName, entity.lastName, entity.birthYear), entity]))
  return (person: { external_id: string | null; first_name: string; last_name: string; birth_year: number | null }, rows: readonly SyncedAssignment[]) => {
    const own = rows.find((row) => row.source_id === sourceId)
    if (own) return { departmentId: own.department_id, teamId: own.team_id }
    const entity = (person.external_id ? byExternalId.get(person.external_id) : undefined) ?? byName.get(nameKey(person.first_name, person.last_name, person.birth_year))
    const chosen = (entity && rows.find((row) => matches(row, resolve(entity)))) ?? rows[0]
    return { departmentId: chosen?.department_id ?? null, teamId: chosen?.team_id ?? null }
  }
}

/** Ersetzt die Zuordnung dieser Quelle. Von Hand gesetzte und die anderer Quellen bleiben. */
export async function writeSourceAssignment(service: SupabaseClient, params: { organizationId: string; personId: string; sourceId: string; departmentId: string; teamId: string | null }): Promise<void> {
  const removed = await service.from('directory_person_assignments').delete().eq('person_id', params.personId).eq('source_id', params.sourceId)
  if (removed.error) throw removed.error
  const added = await service.from('directory_person_assignments').insert({
    organization_id: params.organizationId, person_id: params.personId, department_id: params.departmentId, team_id: params.teamId, source_id: params.sourceId,
  })
  // 23505: dieselbe Zuordnung ist schon von Hand gesetzt und bleibt das.
  if (added.error && added.error.code !== '23505') throw added.error
}
