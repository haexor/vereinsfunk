import type { Permission } from '@vereinsfunk/authorization'
import type { ScopeModules } from '@vereinsfunk/contracts'
import { anchorScopes, canUsePermissionAtScope } from '../modules/registry'
import type { SessionScope } from '../composables/useSession'
import { ApiRequestError } from './apiClient'
import type { CalendarEventRow, CalendarFixtureRow } from './clubCalendar'
import { localDateKey } from './memberDates'

// Plan 062: Spiele und Termine von Hand, ohne Netz und ohne Vue.

export type EntryKind = 'spiel' | 'termin'
export interface EntryGroup { value: string; label: string; departmentId: string | null; teamId: string | null }
export interface EntryForm {
  group: string
  // Gegner beim Spiel, Titel beim Termin.
  name: string
  place: string
  date: string
  lastDate: string
  time: string
  // '': offen, wer zuhause spielt.
  side: 'home' | 'away' | ''
  ownScore: string
  opponentScore: string
}

const groupValue = (departmentId: string | null, teamId: string | null) =>
  teamId ? `team:${departmentId}:${teamId}` : departmentId ? `department:${departmentId}` : 'organization'

function groupOf(value: string): { departmentId: string | null; teamId: string | null } {
  const [, departmentId, teamId] = value.split(':')
  return { departmentId: departmentId ?? null, teamId: teamId ?? null }
}

/** Die Gruppen, in denen die Person eintragen darf. Ein Spiel gehoert immer zu einer Abteilung. */
export function manageableGroups(organization: SessionScope, modules: readonly ScopeModules[] | null, permission: Permission): EntryGroup[] {
  const { organizationId } = organization
  const groups = [
    ...(permission === 'event.manage' ? [{ label: `${organization.organizationName} (ganzer Verein)`, departmentId: null as string | null, teamId: null as string | null }] : []),
    ...organization.departments.flatMap((department) => [
      { label: department.name, departmentId: department.id as string | null, teamId: null as string | null },
      ...department.teams.map((team) => ({ label: team.name, departmentId: department.id as string | null, teamId: team.id as string | null })),
    ]),
  ]
  const may = (departmentId: string | null, teamId: string | null) => {
    const target = { organizationId, departmentId, teamId }
    return canUsePermissionAtScope(modules, anchorScopes(organization, target), target, permission)
  }
  return groups
    // Wer die Abteilung verwaltet, darf in jede ihrer Mannschaften, auch ohne eigene Rolle dort.
    .filter((group) => may(group.departmentId, group.teamId) || (group.teamId !== null && may(group.departmentId, null)))
    .map((group) => ({ value: groupValue(group.departmentId, group.teamId), ...group }))
}

/** Die oben gewaehlte Gruppe, sonst die erste darunter. */
export function defaultGroup(groups: readonly EntryGroup[], scope: { departmentId: string | null; teamId: string | null }): string {
  const chosen = groups.find((group) => group.departmentId === scope.departmentId && group.teamId === scope.teamId)
  const below = groups.find((group) => group.departmentId === scope.departmentId)
  return (chosen ?? below ?? groups[0])?.value ?? ''
}

export const emptyForm = (group: string, date: string): EntryForm =>
  ({ group, name: '', place: '', date, lastDate: '', time: '', side: 'home', ownScore: '', opponentScore: '' })

export function entryBody(kind: EntryKind, form: EntryForm) {
  const group = groupOf(form.group)
  const place = form.place.trim() || null
  if (kind === 'termin') {
    return { ...group, title: form.name.trim(), locationName: place, date: form.date, lastDate: form.lastDate > form.date ? form.lastDate : null, time: form.time || null }
  }
  const score = (value: string) => (value !== '' ? Number(value) : null)
  return {
    ...group, opponentName: form.name.trim(), isHome: form.side === '' ? null : form.side === 'home', venueName: place,
    date: form.date || null, time: form.date ? form.time || null : null,
    ownScore: score(form.ownScore), opponentScore: score(form.opponentScore),
  }
}

const timeOf = (value: string, timeZone: string) => new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit', timeZone }).format(new Date(value))

export function formFromOccasion(kind: EntryKind, row: CalendarFixtureRow | CalendarEventRow, timeZone: string): EntryForm {
  const group = groupValue(row.department_id, row.team_id)
  if (kind === 'termin') {
    const event = row as CalendarEventRow
    const date = localDateKey(new Date(event.starts_at), timeZone)
    // Ein Ende um Mitternacht gehoert noch zum Tag davor.
    const end = event.ends_at ? localDateKey(new Date(Date.parse(event.ends_at) - 1), timeZone) : date
    return { ...emptyForm(group, date), name: event.title, place: event.location_name ?? '', lastDate: end > date ? end : '', time: event.all_day ? '' : timeOf(event.starts_at, timeZone) }
  }
  const fixture = row as CalendarFixtureRow
  const own = fixture.is_home === false ? fixture.away_score : fixture.home_score
  const opponent = fixture.is_home === false ? fixture.home_score : fixture.away_score
  return {
    ...emptyForm(group, fixture.kickoff_at ? localDateKey(new Date(fixture.kickoff_at), timeZone) : ''),
    name: fixture.opponent_name ?? '', place: fixture.venue_name ?? '',
    time: fixture.kickoff_at && fixture.kickoff_time_confirmed ? timeOf(fixture.kickoff_at, timeZone) : '',
    side: fixture.is_home === null ? '' : fixture.is_home ? 'home' : 'away', ownScore: own?.toString() ?? '', opponentScore: opponent?.toString() ?? '',
  }
}

export function entryErrorText(error: unknown): string {
  const code = error instanceof ApiRequestError ? error.code : ''
  if (code === 'entry_in_use') return 'Dazu gibt es schon Beiträge oder eine Auswertung. Sage den Eintrag stattdessen ab.'
  if (code === 'group_locked') return 'Dazu gibt es schon Beiträge oder eine Auswertung. Die Gruppe lässt sich nicht mehr ändern.'
  if (code === 'already_saved') return 'Der Eintrag wurde beim ersten Versuch schon gespeichert. Öffne ihn im Kalender und ändere ihn dort.'
  if (code === 'managed_by_source') return 'Dieser Eintrag kommt aus einer Datenquelle und wird dort geändert.'
  if (error instanceof ApiRequestError && error.statusCode === 403) return 'Dafür fehlt dir die Berechtigung in dieser Gruppe.'
  return 'Das hat nicht geklappt. Bitte versuche es noch einmal.'
}
