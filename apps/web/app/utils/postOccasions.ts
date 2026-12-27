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

/** Wie loadScheduleOccasion() in der API: Ein Spiel braucht seine Abteilung, ein Termin passt auch darunter. */
function belongsTo({ kind, departmentId, teamId }: Pick<PostOccasion, 'kind' | 'departmentId' | 'teamId'>, scope: ActiveScope): boolean {
  if (kind === 'fixture') return departmentId === scope.departmentId && (!scope.teamId || teamId === scope.teamId)
  return (!departmentId || departmentId === scope.departmentId) && (!teamId || !scope.teamId || teamId === scope.teamId)
}

/**
 * Adresse zum Schreiben; null, wenn die Person dort nicht schreiben darf. Passt die gewaehlte Gruppe nicht,
 * wechselt sie in die des Termins, auf Vereinsebene also immer bei einem Spiel.
 */
export function occasionLink(occasion: Pick<PostOccasion, 'kind' | 'path' | 'departmentId' | 'teamId'>, organization: SessionScope, scope: ActiveScope, canWrite: (scope: ActiveScope) => boolean): string | null {
  if (scope.departmentId && belongsTo(occasion, scope)) return canWrite(scope) ? occasion.path : null
  const target = nearestGroup(organization, occasion).scope
  if (!canWrite(target) || (occasion.departmentId && !target.departmentId)) return null
  return target.departmentId ? withScope(occasion.path, target) : occasion.path
}
