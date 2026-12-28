import type { AssignedApprovalStage, OnboardingStep } from '@vereinsfunk/contracts'
import { z } from 'zod'
import { selectableTeams, type ActiveScope } from '../composables/useScope'
import type { SessionScope } from '../composables/useSession'
import { localDateKey } from './memberDates'

// Plan 059, PR 4: was auf der Startseite steht, ohne Netz und ohne Vue.

export interface StartTask {
  key: string
  title: string
  // Gruppe, in der die Aufgabe liegt; Oeffnen wechselt dorthin.
  groupName: string
  clubName: string
  scope: ActiveScope
  area: string
  action: string
  to: string
  isOverdue: boolean
}

/** Die naechste Gruppe, die die Person als Bereich waehlen kann: Mannschaft, Abteilung oder Verein. */
export function nearestGroup(
  organization: SessionScope,
  target: { departmentId: string | null; teamId: string | null },
): { name: string; scope: ActiveScope } {
  const { organizationId } = organization
  const department = organization.departments.find((item) => item.id === target.departmentId)
  if (!department) return { name: organization.organizationName, scope: { organizationId, departmentId: null, teamId: null } }
  const team = selectableTeams(organization, department).find((item) => item.id === target.teamId)
  return { name: team?.name ?? department.name, scope: { organizationId, departmentId: department.id, teamId: team?.id ?? null } }
}

export function approvalTask(organization: SessionScope, stage: AssignedApprovalStage): StartTask {
  const group = nearestGroup(organization, stage.post ?? { departmentId: null, teamId: null })
  return {
    key: `approval:${stage.id}`,
    title: stage.post?.title ? `Beitrag freigeben: ${stage.post.title}` : 'Beitrag freigeben',
    groupName: group.name,
    clubName: organization.organizationName,
    scope: group.scope,
    area: 'Social Media',
    action: 'Ansehen',
    to: stage.post ? `/beitraege/${stage.post.id}` : '/beitraege',
    isOverdue: stage.isOverdue,
  }
}

/** Was dem Verein zur Einrichtung noch fehlt. */
export function setupTasks(
  organization: SessionScope,
  state: { hasLogo: boolean; hasResponsiblePerson: boolean; completedSteps: readonly OnboardingStep[] },
): StartTask[] {
  const group = nearestGroup(organization, { departmentId: null, teamId: null })
  const task = (key: OnboardingStep, title: string, to: string): StartTask => ({
    key: `${key}:${organization.organizationId}`, title, groupName: group.name, clubName: organization.organizationName, scope: group.scope, area: 'Verein', action: 'Festlegen', to, isOverdue: false,
  })
  return [
    ...(state.hasLogo || state.completedSteps.includes('branding') ? [] : [task('branding', 'Logo und Farben festlegen', '/marke')]),
    ...(state.hasResponsiblePerson || state.completedSteps.includes('responsible_person')
      ? []
      : [task('responsible_person', 'Verantwortliche Ansprechperson bestätigen', '/einstellungen/impressum')]),
  ]
}

/** Zweite Zeile einer Aufgabe. „Fußball“ gibt es in vielen Vereinen, deshalb steht der Verein bei mehreren dabei. */
export function taskDetail(task: StartTask, hasSeveralClubs: boolean): string {
  const club = hasSeveralClubs && task.clubName !== task.groupName ? [task.clubName] : []
  return [task.groupName, ...club, task.area].join(', ')
}

export function sortTasks(tasks: readonly StartTask[]): StartTask[] {
  return [...tasks].sort((a, b) => Number(b.isOverdue) - Number(a.isOverdue))
}

export const UpcomingFixtureSchema = z.object({
  id: z.uuid(),
  department_id: z.uuid().nullable(),
  team_id: z.uuid().nullable(),
  opponent_name: z.string().nullable(),
  own_team_label: z.string().nullable(),
  kickoff_at: z.string(),
  kickoff_time_confirmed: z.boolean(),
  venue_name: z.string().nullable(),
  is_home: z.boolean().nullable(),
})
export const PlayedFixtureSchema = UpcomingFixtureSchema
  .omit({ venue_name: true, kickoff_time_confirmed: true })
  .extend({ is_home: z.boolean(), home_score: z.int(), away_score: z.int() })
/** Auswertung eines Spiels; null, wenn die Person die Mannschaft im PlayerBoard nicht oeffnen kann. */
export function matchAnalysisPath(match: { id: string; team_id: string | null }, teams: readonly { id: string }[]): string | null {
  return teams.some((team) => team.id === match.team_id) ? `/playerboard/spiele/${match.id}?team=${match.team_id}` : null
}
export const UpcomingEventSchema = z.object({
  id: z.uuid(),
  department_id: z.uuid().nullable(),
  team_id: z.uuid().nullable(),
  title: z.string(),
  starts_at: z.string(),
  all_day: z.boolean(),
  location_name: z.string().nullable(),
})
export type PlayedFixture = z.infer<typeof PlayedFixtureSchema>

export interface UpcomingDate {
  key: string
  day: string
  title: string
  detail: string
  source: { kind: 'fixture' | 'event'; id: string; departmentId: string | null; teamId: string | null }
}

export const UPCOMING_LIMIT = 3

export function matchTitle(fixture: { opponent_name: string | null; own_team_label: string | null }): string {
  const opponent = fixture.opponent_name ?? 'unbekannten Gegner'
  return fixture.own_team_label ? `${fixture.own_team_label} gegen ${opponent}` : `Spiel gegen ${opponent}`
}

/** Ergebnis aus Sicht der eigenen Mannschaft, passend zu matchTitle(). */
export function fixtureScore(fixture: { is_home: boolean; home_score: number; away_score: number }): string {
  return fixture.is_home ? `${fixture.home_score}:${fixture.away_score}` : `${fixture.away_score}:${fixture.home_score}`
}

/** Tag eines Zeitpunkts oder eines reinen Datums (YYYY-MM-DD), z. B. "Sa., 14. März". */
export function formatDay(value: string, timeZone: string): string {
  return new Intl.DateTimeFormat('de-DE', { weekday: 'short', day: 'numeric', month: 'long', timeZone: value.length === 10 ? 'UTC' : timeZone })
    .format(new Date(value))
}

/** Die naechsten Termine aus Spielen und Veranstaltungen in der Zeitzone des Vereins. */
export function upcomingDates(
  rows: {
    fixtures: readonly z.infer<typeof UpcomingFixtureSchema>[]
    events: readonly z.infer<typeof UpcomingEventSchema>[]
  },
  timeZone: string,
): UpcomingDate[] {
  const time = (value: string) => new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit', timeZone }).format(new Date(value))
  const join = (...parts: (string | null | false)[]) => parts.filter(Boolean).join(', ')
  // Sortiert nach Tag, dann Uhrzeit; ohne Uhrzeit zuerst.
  const dated = [
    ...rows.events.map((row) => ({
      sort: `${localDateKey(new Date(row.starts_at), timeZone)}T${row.all_day ? '' : time(row.starts_at)}`,
      date: {
        key: `event:${row.id}`, source: { kind: 'event' as const, id: row.id, departmentId: row.department_id, teamId: row.team_id },
        day: formatDay(row.starts_at, timeZone), title: row.title,
        detail: join(!row.all_day && time(row.starts_at), row.location_name),
      },
    })),
    ...rows.fixtures.map((row) => ({
      sort: `${localDateKey(new Date(row.kickoff_at), timeZone)}T${row.kickoff_time_confirmed ? time(row.kickoff_at) : ''}`,
      date: {
        key: `fixture:${row.id}`, source: { kind: 'fixture' as const, id: row.id, departmentId: row.department_id, teamId: row.team_id },
        day: formatDay(row.kickoff_at, timeZone), title: matchTitle(row),
        detail: join(row.kickoff_time_confirmed ? time(row.kickoff_at) : 'Uhrzeit offen', row.venue_name ?? (row.is_home === null ? null : row.is_home ? 'zu Hause' : 'auswärts')),
      },
    })),
  ]
  return dated.sort((a, b) => (a.sort < b.sort ? -1 : a.sort > b.sort ? 1 : 0)).slice(0, UPCOMING_LIMIT).map((item) => item.date)
}
