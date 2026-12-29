import type { AppModule, GroupSizesResponse, PolicySetting, ScopeLevel, ScopeModules } from '@vereinsfunk/contracts'
import { selectableTeams, withScope } from '../composables/useScope'
import { appModuleOrder, appModuleRegistry, blockedByLabel, moduleToggleState, scopeModulesFor } from '../modules/registry'
import { ApiRequestError } from './apiClient'

// Plan 061: Verein, Abteilungen und Mannschaften fuer die Uebersicht und die Seite einer Gruppe.
export interface ClubGroup {
  scope: ScopeLevel
  id: string
  name: string
  organizationId: string
  // Bei einer Abteilung ihre eigene.
  departmentId: string | null
  isArchived: boolean
  // null: Die Person darf die Mitglieder dieser Gruppe nicht sehen, oder die Zahl liess sich nicht laden.
  people: number | null
  setting: PolicySetting | null
}

export type RuleField = 'inviteAllowed' | 'postsVisibleOrgWide'
export const groupKinds: Record<ScopeLevel, string> = { organization: 'Verein', department: 'Abteilung', team: 'Mannschaft' }

/** Der Verein, dann jede Abteilung mit ihren Mannschaften. */
export function buildClubGroups({ organization, departments, teams, settings, sizes }: {
  organization: { organizationId: string; organizationName: string }
  departments: readonly { id: string; name: string; archived_at: string | null }[]
  teams: readonly { id: string; name: string; department_id: string; archived_at: string | null }[]
  settings: readonly PolicySetting[]
  sizes: GroupSizesResponse['sizes']
}): ClubGroup[] {
  const { organizationId } = organization
  const group = (scope: ScopeLevel, id: string, name: string, departmentId: string | null, isArchived: boolean): ClubGroup => ({
    scope, id, name, organizationId, departmentId, isArchived,
    people: sizes.find((entry) => entry.scopeId === id)?.people ?? null,
    setting: settings.find((entry) => entry.scopeId === id) ?? null,
  })
  const toTeam = (team: (typeof teams)[number]) => group('team', team.id, team.name, team.department_id, team.archived_at !== null)
  return [
    group('organization', organizationId, organization.organizationName, null, false),
    ...departments.flatMap((department) => [
      group('department', department.id, department.name, department.id, department.archived_at !== null),
      ...teams.filter((team) => team.department_id === department.id).map(toTeam),
    ]),
    // Mit einer Rolle nur in der Mannschaft ist deren Abteilung nicht lesbar.
    ...teams.filter((team) => !departments.some((department) => department.id === team.department_id)).map(toTeam),
  ]
}

const departmentOf = (group: ClubGroup, groups: readonly ClubGroup[]) => groups.find((entry) => entry.scope === 'department' && entry.id === group.departmentId)

/** Aktive Abteilungen mit ihren Mannschaften, daneben alles Archivierte samt den Mannschaften archivierter Abteilungen. */
export function groupSections(groups: readonly ClubGroup[]): { active: { department: ClubGroup; teams: ClubGroup[] }[]; archived: ClubGroup[] } {
  const below = groups.filter((group) => group.scope !== 'organization')
  const isArchived = (group: ClubGroup) => group.isArchived || (departmentOf(group, groups)?.isArchived ?? false)
  const active = below.filter((group) => !isArchived(group))
  return {
    active: active.filter((group) => group.scope === 'department' || !departmentOf(group, groups)).map((department) => ({
      department, teams: active.filter((team) => team.scope === 'team' && team !== department && team.departmentId === department.id),
    })),
    archived: below.filter(isArchived),
  }
}

export const peopleCount = (people: number | null) => (people === null ? '' : `${people} ${people === 1 ? 'Person' : 'Personen'}`)

/** Art der Gruppe, wozu sie gehoert und wie viele Personen sie hat. */
export function groupLine(group: ClubGroup, groups: readonly ClubGroup[]): string {
  const department = group.scope === 'team' ? departmentOf(group, groups) : undefined
  return [department ? `${groupKinds.team} in ${department.name}` : groupKinds[group.scope], peopleCount(group.people), group.isArchived ? 'archiviert' : ''].filter(Boolean).join(', ')
}

/** Name der obersten Ebene, die diese Regel ausgeschaltet hat. null: Die Gruppe entscheidet selbst. */
export function lockedBy(group: ClubGroup, groups: readonly ClubGroup[], rule: RuleField): string | null {
  if (!group.setting?.[rule].lockedByAncestor) return null
  const above = [groups.find((entry) => entry.scope === 'organization'), departmentOf(group, groups)]
  return above.find((entry) => entry?.setting?.[rule].ownValue === false)?.name ?? 'der Ebene darüber'
}

/** Ob ein Modul in dieser Gruppe aktiv ist. Unbekannt zaehlt als aktiv, wie in useScopeModules(). */
export function hasModule(entries: readonly ScopeModules[] | null, group: ClubGroup, module: AppModule): boolean {
  const state = scopeModulesFor(entries ?? [], { organizationId: group.organizationId, departmentId: group.departmentId, teamId: group.scope === 'team' ? group.id : null })
  return state?.modules.find((item) => item.module === module)?.enabled ?? true
}

/** Mitgliederliste dieser Gruppe. Eine Mannschaft, die nicht waehlbar ist (selectableTeams), zeigt die ihrer Abteilung. */
export function peopleLink(group: ClubGroup, session: { organizationRoles: readonly unknown[]; departments: readonly { id: string; roles: readonly unknown[]; teams: readonly { id: string; roles: readonly unknown[] }[] }[] }): { to: string; label: string } {
  const isSelectable = session.departments.some((department) => selectableTeams(session, department).some((team) => team.id === group.id))
  const isDepartmentList = group.scope === 'team' && !isSelectable
  return {
    to: withScope('/mitglieder', { organizationId: group.organizationId, departmentId: group.departmentId, teamId: group.scope === 'team' && isSelectable ? group.id : null }),
    label: isDepartmentList ? 'Mitglieder der Abteilung ansehen' : 'Mitglieder ansehen',
  }
}

const ERRORS: Record<string, string> = {
  // Der Name ist das letzte Stueck der oeffentlichen Adresse (ADR-014).
  team_name_taken: 'In dieser Abteilung gibt es schon eine Mannschaft mit diesem Namen. Groß- und Kleinschreibung und Sonderzeichen zählen dabei nicht.',
  structure_limit_reached: 'Mehr Abteilungen oder Mannschaften sind in eurem Tarif nicht enthalten.',
  last_department_cannot_be_deleted: 'Das ist die letzte Abteilung des Vereins. Sie lässt sich nicht löschen.',
  department_delete_blocked: 'Zu dieser Abteilung gehören schon Inhalte. Du kannst sie stattdessen archivieren.',
  team_delete_blocked: 'Zu dieser Mannschaft gehören schon Inhalte. Du kannst sie stattdessen archivieren.',
  forbidden: 'Das darfst du in dieser Gruppe nicht.',
}
export function groupErrorMessage(error: unknown, fallback: string): string {
  return (error instanceof ApiRequestError && ERRORS[error.code]) || fallback
}

/** Die Module einer Gruppe: an oder aus, hier schaltbar, und sonst warum nicht. */
export function moduleRows(entry: ScopeModules) {
  return appModuleOrder.filter((module) => !entry.unavailable?.includes(module)).map((module) => {
    const state = moduleToggleState(entry, module)
    const blockedBy = entry.modules.find((item) => item.module === module)?.blockedBy ?? null
    return {
      module,
      label: appModuleRegistry[module].label,
      isOn: state === 'inherited' || state === 'selected',
      canSwitch: entry.canEdit && state !== 'locked',
      reason: state === 'locked' ? blockedByLabel(blockedBy, entry.scope) : '',
    }
  })
}

export function moduleErrorMessage(error: unknown): string {
  const code = error instanceof ApiRequestError ? error.code : ''
  if (code === 'module_has_active_publications') {
    const { publications } = (error as ApiRequestError).data as { publications?: unknown }
    const count = Array.isArray(publications) ? publications.length : 0
    const which = count === 1 ? '1 Veröffentlichung ist' : `${count || 'Mehrere'} Veröffentlichungen sind`
    return `Social Media lässt sich hier nicht abschalten: ${which} eingeplant oder läuft. Brich sie zuerst ab oder warte, bis sie erschienen sind.`
  }
  if (code === 'module_not_available') return 'Dieses Modul ist weiter oben oder im Tarif nicht aktiv.'
  if (code === 'forbidden') return 'Du darfst die Module dieser Gruppe nicht ändern.'
  return 'Die Modulauswahl konnte nicht gespeichert werden.'
}
