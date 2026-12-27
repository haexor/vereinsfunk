import { withScope, type ActiveScope } from '../composables/useScope'
import type { SessionScope } from '../composables/useSession'
import { fixtureScore, formatDay, matchTitle, nearestGroup, type PlayedFixture, type UpcomingDate } from './startPage'

export interface PostOccasion {
  key: string
  kind: 'fixture' | 'event'
  id: string
  title: string
  detail: string
  action: string
  path: string
  departmentId: string | null
  teamId: string | null
}

/** Worueber sich gerade schreiben laesst: die letzten Spiele, danach die naechsten Termine. */
export function postOccasions(recentMatches: readonly PlayedFixture[], dates: readonly UpcomingDate[], timeZone: string): PostOccasion[] {
  return [
    ...recentMatches.map((match) => ({
      key: `fixture:${match.id}`, kind: 'fixture' as const, id: match.id, title: matchTitle(match),
      detail: `${formatDay(match.kickoff_at, timeZone)}, ${fixtureScore(match)}`,
      action: 'Berichten', path: `/erstellen?fixtureId=${match.id}`, departmentId: match.department_id, teamId: match.team_id,
    })),
    ...dates.map(({ key, title, day, detail, source }) => ({
      key, ...source, title, detail: [day, detail].filter(Boolean).join(', '),
      action: source.kind === 'fixture' ? 'Ankündigen' : 'Einladen',
      path: source.kind === 'fixture' ? `/erstellen?fixtureId=${source.id}` : `/erstellen?clubEventId=${source.id}`,
    })),
  ]
}

/**
 * Adresse zum Schreiben; null, wenn die Person dort nicht schreiben darf. Auf Vereinsebene wechselt sie in
 * die Gruppe des Termins: Ein Spiel gehoert immer zu einer Abteilung.
 */
export function occasionLink(occasion: Pick<PostOccasion, 'path' | 'departmentId' | 'teamId'>, organization: SessionScope, scope: ActiveScope, canWrite: (scope: ActiveScope) => boolean): string | null {
  if (scope.departmentId) return canWrite(scope) ? occasion.path : null
  const target = nearestGroup(organization, occasion).scope
  if (!canWrite(target) || (occasion.departmentId && !target.departmentId)) return null
  return target.departmentId ? withScope(occasion.path, target) : occasion.path
}
