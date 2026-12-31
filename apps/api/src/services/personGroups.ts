import type { SupabaseClient } from '@supabase/supabase-js'
import type { PermissionScope } from '../auth.js'
import type { Group } from './groupRights.js'
import { toPermissionScope } from './scopeAuthorization.js'

/** Zeile aus directory_person_assignments (specs/010). */
export interface AssignmentRow { id: string; department_id: string; team_id: string | null }

export const ASSIGNMENT_COLUMNS = 'id, department_id, team_id'
/** Einbettung in eine Abfrage auf directory_people; mit dem Nutzer-Client nur die sichtbaren. */
export const ASSIGNMENT_EMBED = `assignments:directory_person_assignments(${ASSIGNMENT_COLUMNS})`

export const toGroup = (row: AssignmentRow) => ({ departmentId: row.department_id, teamId: row.team_id })

/** Gruppen einer Person. Ohne Zuordnung gehoert sie allein zum Verein. */
export const groupsOfPerson = (rows: readonly AssignmentRow[]): Group[] =>
  rows.length > 0 ? rows.map(toGroup) : [{ departmentId: null, teamId: null }]

/** Jeder Bereich, in dem ein Recht auf diese Person gelten kann. Vereinsrechte gelten in allen. */
export const scopesOfPerson = (organizationId: string, rows: readonly AssignmentRow[]): PermissionScope[] =>
  groupsOfPerson(rows).map((group) => toPermissionScope(organizationId, group.departmentId, group.teamId))

export const departmentsOfPerson = (rows: readonly AssignmentRow[]): string[] => [...new Set(rows.map((row) => row.department_id))]

export const departmentScopesOfPerson = (organizationId: string, rows: readonly AssignmentRow[]): PermissionScope[] => {
  const departments = departmentsOfPerson(rows)
  return departments.length > 0 ? departments.map((id) => toPermissionScope(organizationId, id)) : [toPermissionScope(organizationId)]
}

export async function isInTeam(service: SupabaseClient, personId: string, teamId: string): Promise<boolean> {
  return (await loadAssignments(service, personId)).some((row) => row.team_id === teamId)
}

export async function hasLeft(service: SupabaseClient, personId: string): Promise<boolean> {
  const person = await service.from('directory_people').select('status').eq('id', personId).single()
  if (person.error) throw person.error
  return person.data.status === 'left'
}

/** Alle Zuordnungen, auch die fuer die anfragende Person unsichtbaren. Nur mit dem Service-Client. */
export async function loadAssignments(service: SupabaseClient, personId: string): Promise<AssignmentRow[]> {
  const rows = await service.from('directory_person_assignments').select(ASSIGNMENT_COLUMNS).eq('person_id', personId).order('created_at').order('id')
  if (rows.error) throw rows.error
  return rows.data as AssignmentRow[]
}
