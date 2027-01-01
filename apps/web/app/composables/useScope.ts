import { hasPermission, type Grant, type Permission } from '@vereinsfunk/authorization'
import { z } from 'zod'
import { useDeviceState } from './useDeviceState'

// Sowohl Nuxt-State als auch das Cookie koennen aus einem frueheren Client-Build oder einer
// manipulierten Browser-Nutzlast stammen. Beide werden vor der Membership-Pruefung strikt
// validiert, damit sie keine unvollstaendigen Scope-Objekte in die App tragen.
export const ActiveScopeSchema = z.object({
  organizationId: z.string().min(1),
  departmentId: z.string().min(1).nullable(),
  // Fehlt in Cookies von vor der Mannschaftsauswahl.
  teamId: z.string().min(1).nullable().default(null),
}).strict()

export type ActiveScope = z.infer<typeof ActiveScopeSchema>

export function parseActiveScope(candidate: unknown): ActiveScope | null {
  const parsed = ActiveScopeSchema.safeParse(candidate)
  return parsed.success ? parsed.data : null
}

/** Wer eines davon ueber einer Mannschaft hat, kann sie als Arbeitsbereich waehlen. */
export const WORKSPACE_PERMISSIONS: readonly Permission[] = ['training.view', 'training.manage', 'playerboard.manage', 'card.view', 'card.manage']

// Als Arbeitsbereich waehlbar: die eigenen Mannschaften, und fuer die Leitung einer Abteilung oder
// des Vereins alle darunter -- PlayerBoard arbeitet je Mannschaft (Plan 063). Leitung ist, wer
// darueber die Trainings oder die Karten sehen darf; eine Nebenrolle wie Redaktion zaehlt nicht.
export function selectableTeams<T extends { roles: readonly unknown[] }>(
  organization: { organizationRoles: readonly unknown[] },
  department: { roles: readonly unknown[]; teams: readonly T[] },
  permissions: readonly Permission[] = WORKSPACE_PERMISSIONS,
): T[] {
  const grants = [...organization.organizationRoles, ...department.roles] as Grant[]
  const leads = permissions.some((permission) => hasPermission(grants, permission))
  return department.teams.filter((team) => leads || team.roles.length > 0)
}

/** Auswahlwert des Bereichsumschalters; Gegenstueck zu fromScopeSelection. */
export function toScopeSelection(scope: ActiveScope | null): string {
  if (scope?.teamId) return `team:${scope.teamId}`
  return scope?.departmentId ? `department:${scope.departmentId}` : 'organization'
}

/** Bereich zum Auswahlwert; null bei einer Mannschaft, die es im Verein nicht gibt. */
export function fromScopeSelection(
  organization: { organizationId: string; departments: readonly { id: string; teams: readonly { id: string }[] }[] },
  selection: string,
): ActiveScope | null {
  const { organizationId } = organization
  const [level, id = null] = selection.split(':')
  if (level !== 'team') return { organizationId, departmentId: level === 'department' ? id : null, teamId: null }
  const department = organization.departments.find((item) => item.teams.some((team) => team.id === id))
  return department ? { organizationId, departmentId: department.id, teamId: id } : null
}

/** Adresse, die ihre Gruppe mitbringt; middleware/groupLink.global.ts wechselt dorthin, auch in einem neuen Tab. */
export function withScope(path: string, scope: ActiveScope): string {
  const query = new URLSearchParams({ verein: scope.organizationId, bereich: toScopeSelection(scope) })
  return `${path}${path.includes('?') ? '&' : '?'}${query}`
}

export function findValidScope(scopes: readonly ScopeCandidate[], candidate: ActiveScope | null): ActiveScope | null {
  if (!candidate) return null
  const organization = scopes.find((item) => item.organizationId === candidate.organizationId)
  if (!organization) return null
  const department = organization.departments.find((item) => item.id === candidate.departmentId)
  if (candidate.departmentId && !department) return null
  if (candidate.teamId && !(department && selectableTeams(organization, department).some((team) => team.id === candidate.teamId))) return null
  return candidate
}

interface ScopeCandidate {
  organizationId: string
  organizationRoles: readonly unknown[]
  departments: readonly { id: string; roles: readonly unknown[]; teams: readonly { id: string; roles: readonly unknown[] }[] }[]
}

/**
 * Bereich ohne gemerkte Auswahl: der Verein fuer Personen mit Vereinsrolle, sonst die erste eigene
 * Abteilung oder Mannschaft. Auf Vereinsebene fehlten einem Trainer die Rechte seiner Mannschaft.
 */
export function defaultScope(scopes: readonly ScopeCandidate[]): ActiveScope | null {
  const organization = scopes[0]
  if (!organization) return null
  const { organizationId } = organization
  const club = { organizationId, departmentId: null, teamId: null }
  if (organization.organizationRoles.length > 0) return club
  const ownDepartment = organization.departments.find((item) => item.roles.length > 0)
  if (ownDepartment) return { organizationId, departmentId: ownDepartment.id, teamId: null }
  for (const department of organization.departments) {
    const team = selectableTeams(organization, department)[0]
    if (team) return { organizationId, departmentId: department.id, teamId: team.id }
  }
  return club
}

// Aktive Auswahl von Verein, Abteilung oder Mannschaft. Wird bei jedem Laden gegen useSession() validiert;
// ein gespeicherter Bereich ohne Mitgliedschaft wird verworfen, nicht angezeigt.
export async function useScope() {
  // useState/useDeviceState muessen vor dem await stehen, sonst verlaesst der Aufruf das
  // synchrone Nuxt-Instance-Fenster und schlaegt serverseitig fehl (NUXT_E1001).
  const active = useState<ActiveScope | null>('vf-scope', () => null)
  const remembered = useDeviceState<ActiveScope>('vf-scope-cookie')
  const session = await useSession()
  const scopes = session.value?.scopes ?? []

  const valid = findValidScope(scopes, parseActiveScope(active.value)) ?? findValidScope(scopes, parseActiveScope(remembered.value))
  const next = valid ?? defaultScope(scopes)
  // Jede Seite ruft useScope() auf. Ein neues Objekt mit gleichem Inhalt loeste jedes Mal alle
  // Watcher aus, die am Bereich haengen.
  if (JSON.stringify(active.value) !== JSON.stringify(next)) active.value = next
  // Das Cookie-Schreiben uebernimmt app/plugins/scope-cookie-sync.client.ts - dort laeuft es
  // clientseitig genau einmal pro App-Instanz, statt hier bei jedem useScope()-Aufruf erneut.

  return active
}
