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

/** Ersetzt die Zuordnung dieser Quelle in einem Schritt (set_source_assignment). */
export async function writeSourceAssignment(service: SupabaseClient, params: { organizationId: string; personId: string; sourceId: string; departmentId: string; teamId: string | null }): Promise<void> {
  const result = await service.rpc('set_source_assignment', {
    target_organization_id: params.organizationId, target_person_id: params.personId, target_source_id: params.sourceId,
    target_department_id: params.departmentId, target_team_id: params.teamId,
  })
  if (result.error) throw result.error
}

/** Legt die Person samt Zuordnung an: beides oder nichts. */
export async function createSourcePerson(service: SupabaseClient, person: Record<string, unknown>, group: { departmentId: string | null; teamId: string | null }): Promise<void> {
  const result = await service.rpc('create_source_person', { person, target_department_id: group.departmentId, target_team_id: group.teamId })
  if (result.error) throw result.error
}
