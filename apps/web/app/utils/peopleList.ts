import type { PeopleFilter, PersonConsentState, PersonListItem } from '@vereinsfunk/contracts'
import { roleLabels } from '../composables/roleLabels'
import { toScopeSelection, type ActiveScope } from '../composables/useScope'
import type { SessionScope } from '../composables/useSession'

// Plan 061: eine Person der Mitgliederliste in Worten, ohne Netz und ohne Vue.

export const CONSENT_STATES: Readonly<Record<PersonConsentState, { label: string; tone: string }>> = {
  allowed: { label: 'Fotos erlaubt', tone: 'text-success' },
  limited: { label: 'Nur eingeschränkt', tone: 'text-muted-foreground' },
  expiring: { label: 'Läuft ab', tone: 'text-warning' },
  requested: { label: 'Angefragt', tone: 'text-muted-foreground' },
  missing: { label: 'Einwilligung fehlt', tone: 'text-warning' },
  not_yet_valid: { label: 'Gilt noch nicht', tone: 'text-muted-foreground' },
  // Kein Fehler, sondern die Entscheidung der Person: deshalb nicht rot.
  refused: { label: 'Keine Fotos', tone: 'text-ink' },
}

const FILTER_WORDS: Readonly<Partial<Record<PeopleFilter, string>>> = { consent_open: 'einwilligung', with_access: 'zugang' }
/** Der Filter steht in der Adresse, damit "Zurueck" und Links die gefilterte Liste wieder zeigen. */
export const filterToQuery = (filter: PeopleFilter): string | undefined => FILTER_WORDS[filter]
export function filterFromQuery(word: unknown): PeopleFilter {
  return (Object.keys(FILTER_WORDS) as PeopleFilter[]).find((filter) => FILTER_WORDS[filter] === word) ?? 'all'
}

/** Name einer Abteilung oder Mannschaft; null fuer den Verein selbst und fuer unbekannte Gruppen. */
export function clubGroupName(organization: SessionScope | null, id: string | null): string | null {
  const groups = (organization?.departments ?? []).flatMap((department) => [department, ...department.teams])
  return groups.find((group) => group.id === id)?.name ?? null
}

/** Zweite Zeile einer Person: Gruppen und Rollen. Die oben gewaehlte Gruppe wird nicht noch einmal genannt. */
export function personLine(person: PersonListItem, organization: SessionScope, chosen: ActiveScope): string {
  const chosenId = chosen.teamId ?? chosen.departmentId
  const ownIds = person.groups.map((group) => group.teamId ?? group.departmentId)
  const places = ownIds.filter((id) => id !== chosenId).map((id) => clubGroupName(organization, id)).filter(Boolean).join(', ')
  const roles = person.roles.map(({ scopeId, role }) => {
    const name = ownIds.includes(scopeId) || scopeId === chosenId ? null : clubGroupName(organization, scopeId)
    return name ? `${roleLabels[role]} (${name})` : roleLabels[role]
  })
  return [person.hasLeft ? 'Ausgetreten' : null, person.invited ? 'Eingeladen' : null, person.accessExpired ? 'Zugang abgelaufen' : null, places, roles.join(', ')].filter(Boolean).join(' · ')
}

/** Gruppen, in denen jemand Personen anlegen darf; der Wert ist der von fromScopeSelection(). */
export function groupsForNewPerson(
  organization: SessionScope,
  isAllowed: (scope: { organizationId: string; departmentId?: string; teamId?: string }) => boolean,
): { value: string; label: string }[] {
  const { organizationId } = organization
  const all = [
    { scope: { organizationId }, label: organization.organizationName },
    ...organization.departments.flatMap((department) => [
      { scope: { organizationId, departmentId: department.id }, label: department.name },
      ...department.teams.map((team) => ({ scope: { organizationId, departmentId: department.id, teamId: team.id }, label: `${department.name} · ${team.name}` })),
    ]),
  ]
  return all.filter(({ scope }) => isAllowed(scope))
    .map(({ scope, label }) => ({ value: toScopeSelection({ departmentId: null, teamId: null, ...scope }), label }))
}
