import type { Permission, Role } from '@vereinsfunk/authorization'
import { GroupSizesResponseSchema, PeopleListResponseSchema, type GroupSizesResponse, type PeopleListQuery, type PeopleListResponse, type PersonConsentState, type PersonListItem, type ScopeLevel } from '@vereinsfunk/contracts'
import type { SupabaseClient } from '@supabase/supabase-js'
import { findDisabledModule, permissionScopeKey, type RoleProvider } from '../auth.js'
import type { ModuleStatusProvider } from '../moduleStatus.js'
import { fetchAllRows, fetchAllRowsForIds } from '../supabase.js'
import { ACCESS_PERMISSIONS, loadGroupRights, mayManageInvitation, type Group, type GroupRights } from './groupRights.js'
import { loadOpenInvitations } from './personAccess.js'
import { ASSIGNMENT_EMBED, groupsOfPerson, toGroup, type AssignmentRow } from './personGroups.js'
import { rolesOfLinkedPerson, type LinkedPerson } from './sharedAccount.js'
import { scopeLevelOf } from './scopeAuthorization.js'
import { OPEN_CONSENT_STATES, PERSON_CONSENT_COLUMNS, personConsent, type PersonConsentRow } from './personConsent.js'

const PAGE_SIZE = 50
/** Wer den Stand einer Einwilligung sehen darf. */
export const CONSENT_PERMISSIONS: readonly Permission[] = ['consent.manage', 'post.edit']

export interface PeopleListContext { client: SupabaseClient; service: SupabaseClient; roleProvider: RoleProvider; moduleStatusProvider: ModuleStatusProvider }
type PersonRow = { id: string; assignments: AssignmentRow[] | null; first_name: string; last_name: string; is_minor: boolean; status: string; profile_id: string | null }
type MembershipRow = { user_id: string; role: Role; expires_at: string | null; department_id?: string; team_id?: string }
type Entry = PersonListItem & { sortKey: string }

function groupBy<T, K>(rows: readonly T[], keyOf: (row: T) => K): Map<K, T[]> {
  const grouped = new Map<K, T[]>()
  for (const row of rows) {
    const key = keyOf(row)
    const group = grouped.get(key)
    if (group) group.push(row)
    else grouped.set(key, [row])
  }
  return grouped
}

const byName = new Intl.Collator('de')
const searchable = (value: string) => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()

/** Aufgaben des ganzen Vereins, auch abgelaufene. Was davon sichtbar ist, entscheidet der Aufrufer. */
async function loadMemberships(service: SupabaseClient, organizationId: string): Promise<(Group & { userId: string; role: Role; isValid: boolean })[]> {
  const load = (table: string, columns: string) => fetchAllRows<MembershipRow>((from, to) =>
    service.from(table).select(columns).eq('organization_id', organizationId).order('id').range(from, to) as never)
  const rows = await Promise.all([
    load('organization_memberships', 'user_id, role, expires_at'),
    load('department_memberships', 'user_id, role, expires_at, department_id'),
    load('team_memberships', 'user_id, role, expires_at, department_id, team_id'),
  ])
  return rows.flat().map((row) => ({ userId: row.user_id, role: row.role, isValid: row.expires_at === null || Date.parse(row.expires_at) > Date.now(), departmentId: row.department_id ?? null, teamId: row.team_id ?? null }))
}

/** Stand der Einwilligung je Person. Der ganze Verein auf einmal, damit die Zaehler nicht je hundert Personen eine Abfrage brauchen. */
async function loadConsentStates(service: SupabaseClient, organizationId: string, people: readonly PersonRow[]): Promise<Map<string, PersonConsentState>> {
  if (people.length === 0) return new Map()
  const now = new Date()
  const [records, requests] = await Promise.all([
    fetchAllRows<PersonConsentRow>((from, to) =>
      service.from('consent_records').select(PERSON_CONSENT_COLUMNS).eq('organization_id', organizationId).is('superseded_by', null).order('id').range(from, to) as never),
    fetchAllRows<{ directory_person_id: string; status: string; expires_at: string; responded_at: string | null }>((from, to) =>
      service.from('consent_requests').select('directory_person_id, status, expires_at, responded_at').eq('organization_id', organizationId).in('status', ['sent', 'declined']).order('id').range(from, to)),
  ])
  const recordsByPerson = groupBy(records, (row) => row.directory_person_id)
  const requested = new Set(requests.filter((row) => row.status === 'sent' && Date.parse(row.expires_at) > now.getTime()).map((row) => row.directory_person_id))
  const declined = new Map<string, string>()
  for (const { directory_person_id: id, status, responded_at: at } of requests) {
    if (status === 'declined' && at && Date.parse(at) > Date.parse(declined.get(id) ?? '1970-01-01')) declined.set(id, at)
  }
  return new Map(people.map((person) => [person.id, personConsent(recordsByPerson.get(person.id) ?? [], { isMinor: person.is_minor, hasOpenRequest: requested.has(person.id), declinedAt: declined.get(person.id) ?? null }, now).state]))
}

/** Personen, Aufgaben und Einladungen eines Vereins, soweit die anfragende Person sie sehen darf, und wer davon in welcher Gruppe steht. */
async function loadClubPeople({ client, service }: Pick<PeopleListContext, 'client' | 'service'>, organizationId: string, permitted: GroupRights['permitted']) {
  const [people, allMemberships, invitations, left] = await Promise.all([
    // Auch ausserhalb der Gruppe: Wer hier nur eine Aufgabe hat, soll mit dem Namen aus dem Verzeichnis erscheinen.
    fetchAllRows<PersonRow>((from, to) =>
      client.from('directory_people').select(`id, first_name, last_name, is_minor, status, profile_id, ${ASSIGNMENT_EMBED}`).eq('organization_id', organizationId).order('id').range(from, to)),
    loadMemberships(service, organizationId),
    loadOpenInvitations(service, organizationId),
    // Mit Service-Rechten: Die Einladung ist auch sichtbar, wenn RLS die eingeladene Person nicht mehr zeigt.
    fetchAllRows<{ id: string }>((from, to) =>
      service.from('directory_people').select('id').eq('organization_id', organizationId).eq('status', 'left').order('id').range(from, to)),
  ])
  const visibleInvitations = invitations.filter((row) => mayManageInvitation(permitted, row.group, row.invitation.role))
  const invited = new Set(visibleInvitations.map((row) => row.personId))
  // Wer ausgetreten ist, steht nicht in der Liste; die offene Einladung muss zum Zurueckziehen auffindbar bleiben.
  const personIds = new Set<string | null>(people.filter((person) => person.status !== 'left').map((person) => person.id))
  const memberships = allMemberships.filter((membership) => membership.isValid)
  const accounts = new Set(memberships.map((membership) => membership.userId))
  const visible = groupBy(memberships.filter((membership) => permitted(membership, ACCESS_PERMISSIONS).length > 0), (membership) => membership.userId)
  const rolesOfAccount = (userId: string | null) => (userId ? visible.get(userId) ?? [] : [])
  const everVisible = groupBy(allMemberships.filter((membership) => permitted(membership, ACCESS_PERMISSIONS).length > 0), (membership) => membership.userId)
  const isAccessExpired = (userId: string | null) => userId !== null && !accounts.has(userId) && everVisible.has(userId)
  const personGroups = (person: PersonRow) => groupsOfPerson(person.assignments ?? [])
  const toLinked = (person: PersonRow): LinkedPerson => ({ id: person.id, groups: personGroups(person), hasLeft: person.status === 'left' })
  const linked = groupBy(people, (person) => person.profile_id)
  const rolesOf = <T extends Group>(person: PersonRow, roles: readonly T[]) => rolesOfLinkedPerson(toLinked(person), linked.get(person.profile_id)!.map(toLinked), roles, (role) => role)
  const rolesOfPerson = (person: PersonRow) => rolesOf(person, rolesOfAccount(person.profile_id))
  const hasAccess = (person: PersonRow) => {
    if (person.profile_id === null || !accounts.has(person.profile_id)) return false
    return person.status !== 'left' || rolesOf(person, memberships.filter((role) => role.userId === person.profile_id)).length > 0
  }

  const shownIn = (isChosen: (group: Group) => boolean) => {
    const invitedHere = new Set(visibleInvitations.filter((row) => isChosen(row.group)).map((row) => row.personId))
    return {
      people: people.filter((person) =>
        personGroups(person).some(isChosen) || invitedHere.has(person.id) || rolesOfPerson(person).some(isChosen)),
      // Konten ohne Person im Verzeichnis.
      accountIds: [...everVisible.entries()].filter(([userId, roles]) => !linked.has(userId) && roles.some(isChosen)).map(([userId]) => userId),
    }
  }
  const leftIds = new Set<string | null>(left.map((person) => person.id))
  return { visibleInvitations, invited, personIds, leftIds, accounts, rolesOfAccount, rolesOfPerson, isAccessExpired, hasAccess, personGroups, shownIn }
}

/** Zu einer Abteilung gehoeren auch ihre Mannschaften, zum Verein alle Gruppen. */
const within = (chosen: Group) => (group: Group) => (!chosen.departmentId || group.departmentId === chosen.departmentId) && (!chosen.teamId || group.teamId === chosen.teamId)
const PEOPLE_PERMISSIONS: readonly Permission[] = ['directory.read', ...ACCESS_PERMISSIONS]

/** Wie viele Personen die Liste je Gruppe zeigt, nur fuer Gruppen, deren Liste die anfragende Person oeffnen darf. */
export async function loadGroupSizes({ client, service, roleProvider }: PeopleListContext, auth: { userId: string; accessToken: string }, organizationId: string): Promise<GroupSizesResponse> {
  const { groups, permitted } = await loadGroupRights(service, roleProvider, auth, organizationId)
  const open = groups.filter((group) => groups.some((inner) => within(group)(inner) && permitted(inner, PEOPLE_PERMISSIONS).length > 0))
  if (open.length === 0) return { sizes: [] }
  const { shownIn } = await loadClubPeople({ client, service }, organizationId, permitted)
  return GroupSizesResponseSchema.parse({
    sizes: open.map((group) => {
      const { people, accountIds } = shownIn(within(group))
      return { scope: scopeLevelOf(group), scopeId: group.teamId ?? group.departmentId ?? organizationId, people: people.filter((person) => person.status !== 'left').length + accountIds.length }
    }),
  })
}

/**
 * Alle, die zur gewaehlten Gruppe gehoeren. Jeder Teil hat sein eigenes Recht: Personen ueber RLS mit dem
 * Nutzer-Client, Aufgaben und Einwilligungen nach eigener Pruefung ueber die Service Role, weil
 * team_memberships_select einer Mannschaftsleitung die Aufgaben ihrer Mannschaft nicht zeigt.
 */
export async function loadPeopleList(
  { client, service, roleProvider, moduleStatusProvider }: PeopleListContext,
  auth: { userId: string; accessToken: string },
  organizationId: string,
  query: PeopleListQuery,
): Promise<PeopleListResponse | 'not_found' | 'forbidden'> {
  const { groups, scopeOf, permitted } = await loadGroupRights(service, roleProvider, auth, organizationId)
  const chosen: Group = { departmentId: query.departmentId ?? null, teamId: query.teamId ?? null }
  if (!groups.some((group) => group.departmentId === chosen.departmentId && group.teamId === chosen.teamId)) return 'not_found'

  const isChosen = within(chosen)
  if (!groups.some((group) => isChosen(group) && permitted(group, PEOPLE_PERMISSIONS).length > 0)) return 'forbidden'

  // post.edit gehoert zu Social Media: ohne das Modul zaehlt es nicht (wie requirePermissionAnyOf).
  const consentAccess = new Map<string, Promise<boolean>>()
  const canSeeConsent = (group: Group) => {
    const key = permissionScopeKey(scopeOf(group))
    const granted = permitted(group, CONSENT_PERMISSIONS)
    if (!consentAccess.has(key)) consentAccess.set(key, granted.length === 0 ? Promise.resolve(false) : findDisabledModule(moduleStatusProvider, granted, scopeOf(group)).then((module) => module === null))
    return consentAccess.get(key)!
  }

  const { visibleInvitations, invited, personIds, leftIds, accounts, rolesOfAccount, rolesOfPerson, isAccessExpired, hasAccess, personGroups, shownIn } = await loadClubPeople({ client, service }, organizationId, permitted)
  const { people: shownPeople, accountIds } = shownIn(isChosen)
  const current = shownPeople.filter((person) => person.status !== 'left')
  const consentVisible = await Promise.all(current.map(async (person) => (await Promise.all(personGroups(person).map(canSeeConsent))).includes(true)))
  const [consents, profiles] = await Promise.all([
    loadConsentStates(service, organizationId, current.filter((_, index) => consentVisible[index])),
    fetchAllRowsForIds<{ id: string; display_name: string }>(accountIds, (batch, from, to) => service.from('profiles').select('id, display_name').in('id', batch).order('id').range(from, to)),
  ])
  const accountNames = new Map(profiles.map((profile) => [profile.id, profile.display_name]))

  const toRoles = (roles: ReturnType<typeof rolesOfAccount>) => roles.map(({ departmentId, teamId, role }) => {
    const scope: ScopeLevel = teamId ? 'team' : departmentId ? 'department' : 'organization'
    return { scope, scopeId: teamId ?? departmentId ?? organizationId, role }
  })
  const entries: Entry[] = [
    ...shownPeople.map((person) => ({
      personId: person.id, accountId: person.profile_id, name: `${person.first_name} ${person.last_name}`, groups: (person.assignments ?? []).map(toGroup),
      hasAccess: hasAccess(person), hasLeft: person.status === 'left', invited: invited.has(person.id), accessExpired: isAccessExpired(person.profile_id),
      roles: toRoles(rolesOfPerson(person)), consent: consents.get(person.id) ?? null, sortKey: `${person.last_name} ${person.first_name} ${person.id}`,
    })),
    ...accountIds.map((userId) => {
      const name = accountNames.get(userId) ?? 'Unbekannt'
      return { personId: null, accountId: userId, name, groups: [], hasAccess: accounts.has(userId), hasLeft: false, invited: false, accessExpired: isAccessExpired(userId), roles: toRoles(rolesOfAccount(userId)), consent: null, sortKey: `${name.split(' ').at(-1)} ${name} ${userId}` }
    }),
  ]

  const isOpen = (entry: Entry) => entry.consent !== null && OPEN_CONSENT_STATES.has(entry.consent)
  const members = entries.filter((entry) => !entry.hasLeft)
  const words = searchable(query.q).split(/\s+/).filter(Boolean)
  // Wer ausgetreten ist und noch Zugang hat, soll unter "Mit Zugang" auffallen.
  const matches = (query.filter === 'with_access' || (query.includeLeft && words.length > 0) ? entries : members)
    .filter((entry) => query.filter === 'all' || (query.filter === 'consent_open' ? isOpen(entry) : entry.hasAccess))
    .filter((entry) => { const name = searchable(entry.name); return words.every((word) => name.includes(word)) })
    .sort((a, b) => byName.compare(a.sortKey, b.sortKey))

  return PeopleListResponseSchema.parse({
    items: matches.slice(query.offset, query.offset + PAGE_SIZE),
    hasMore: matches.length > query.offset + PAGE_SIZE,
    looseInvitations: visibleInvitations.filter((row) => isChosen(row.group) && !personIds.has(row.personId)).map((row) => ({ ...row.invitation, personLeft: leftIds.has(row.personId) })),
    counts: {
      all: members.length,
      consentOpen: consentVisible.includes(true) || (await canSeeConsent(chosen)) ? members.filter(isOpen).length : null,
      withAccess: entries.filter((entry) => entry.hasAccess).length,
    },
  })
}
