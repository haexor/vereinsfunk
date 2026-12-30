import { canAssignRole, type Role } from '@vereinsfunk/authorization'
import { AccountRecordSchema, PersonAccessSchema, rolesForScopeLevel, type AccountRecord, type Invitation, type PersonAccess } from '@vereinsfunk/contracts'
import type { SupabaseClient } from '@supabase/supabase-js'
import { INVITATION_COLUMNS, mapInvitationRow } from '../apiMappers.js'
import { findDisabledModule } from '../auth.js'
import { toGrant } from '../grants.js'
import { fetchAllRows } from '../supabase.js'
import { ACCESS_PERMISSIONS, loadGroupRights, mayManageInvitation, type Group } from './groupRights.js'
import type { PeopleListContext } from './peopleList.js'
import { ASSIGNMENT_EMBED, groupsOfPerson, type AssignmentRow } from './personGroups.js'
import { isSameGroup, rolesOfLinkedPerson, type LinkedPerson } from './sharedAccount.js'
import { membershipCapabilities, POLICY_MANAGE_PERMISSION, scopeLevelOf } from './scopeAuthorization.js'

type MembershipRow = { id: string; role: Role; expires_at: string | null; department_id?: string; team_id?: string; added_permissions?: string[]; removed_permissions?: string[] }
type InvitationRow = Record<string, unknown> & { department_id: string | null; team_id: string | null; directory_person_id: string | null }

const groupOf = (row: { department_id?: string | null; team_id?: string | null }): Group => ({ departmentId: row.department_id ?? null, teamId: row.team_id ?? null })

/** Offene Einladungen eines Vereins, die noch gelten. Welche davon sichtbar sind, entscheidet der Aufrufer. */
export async function loadOpenInvitations(service: SupabaseClient, organizationId: string): Promise<{ group: Group; personId: string | null; invitation: Invitation }[]> {
  const rows = await fetchAllRows<InvitationRow>((from, to) =>
    service.from('invitations').select(`${INVITATION_COLUMNS}, directory_person_id`).eq('organization_id', organizationId)
      .is('accepted_at', null).is('revoked_at', null).gt('expires_at', new Date().toISOString()).order('id').range(from, to) as never)
  return rows.map((row) => ({ group: groupOf(row), personId: row.directory_person_id, invitation: mapInvitationRow(row) as Invitation }))
}

/** Ebenen, auf denen das Einladen abgeschaltet ist; eine gesperrte Ebene sperrt alles darunter (authz.resolve_policy_flag). */
async function loadInviteBlocks(service: SupabaseClient, organizationId: string): Promise<(group: Group) => boolean> {
  const rows = await service.from('policy_settings').select('department_id, team_id').eq('organization_id', organizationId).eq('invite_allowed', false)
  if (rows.error) throw rows.error
  const blocked = rows.data.map(groupOf)
  return (group) => blocked.some((block) =>
    block.teamId ? block.teamId === group.teamId : block.departmentId === null || block.departmentId === group.departmentId)
}

/**
 * Zugang einer Person: ihre Aufgaben, offene Einladungen und was die anfragende Person damit tun darf.
 * Dieselben Regeln, die beim Schreiben gelten, damit die Seite nichts anbietet, was dann scheitert.
 * null: Die anfragende Person darf nirgends im Verein Zugang geben oder entziehen.
 */
export async function loadPersonAccess(
  { service, roleProvider, moduleStatusProvider }: PeopleListContext,
  auth: { userId: string; accessToken: string },
  organizationId: string,
  { personId, accountId }: { personId: string | null; accountId: string | null },
): Promise<PersonAccess | null> {
  const { groups, scopeOf, rolesAt, permitted } = await loadGroupRights(service, roleProvider, auth, organizationId)
  const invitesPlayers = (group: Group) => group.teamId !== null && permitted(group, ['player.invite']).length > 0
  if (!groups.some((group) => permitted(group, ACCESS_PERMISSIONS).length > 0 || invitesPlayers(group))) return null

  const loadRoles = async (table: string, columns: string): Promise<MembershipRow[]> => {
    if (accountId === null) return []
    return fetchAllRows<MembershipRow>((from, to) =>
      service.from(table).select(columns).eq('organization_id', organizationId).eq('user_id', accountId).order('id').range(from, to) as never)
  }
  const loadTrust = async () => {
    if (accountId === null) return []
    const rows = await service.from('member_review_trust').select('id, department_id, team_id, submit_allowed, review_requirement, reason, expires_at').eq('organization_id', organizationId).eq('user_id', accountId)
    if (rows.error) throw rows.error
    return rows.data
  }
  // Mit der Service Role: Das Geschwisterkind kann in einer Gruppe stehen, die der Anfragende nicht sieht.
  const loadLinkedPeople = async (): Promise<LinkedPerson[]> => {
    if (accountId === null || personId === null) return []
    const rows = await service.from('directory_people').select(`id, status, ${ASSIGNMENT_EMBED}`).eq('organization_id', organizationId).eq('profile_id', accountId)
    if (rows.error) throw rows.error
    return (rows.data as unknown as { id: string; status: string; assignments: AssignmentRow[] | null }[])
      .map((row) => ({ id: row.id, groups: groupsOfPerson(row.assignments ?? []), hasLeft: row.status === 'left' }))
  }
  const [isInviteBlocked, invitations, trust, linked, ...memberships] = await Promise.all([
    loadInviteBlocks(service, organizationId),
    personId === null ? [] : loadOpenInvitations(service, organizationId),
    loadTrust(),
    loadLinkedPeople(),
    loadRoles('organization_memberships', 'id, role, expires_at, added_permissions, removed_permissions'),
    loadRoles('department_memberships', 'id, role, expires_at, department_id, added_permissions, removed_permissions'),
    loadRoles('team_memberships', 'id, role, expires_at, department_id, team_id, added_permissions, removed_permissions'),
  ])
  const held = memberships.flat().map((row) => ({ ...row, group: groupOf(row) }))
  const place = (group: Group) => ({ scope: scopeLevelOf(group), scopeId: group.teamId ?? group.departmentId ?? organizationId })
  // Eine Aufgabe, die jemand in der Gruppe schon hat, laesst sich dort kein zweites Mal vergeben.
  const assignable = (group: Group) => rolesForScopeLevel(scopeLevelOf(group))
    .filter((role) => canAssignRole(rolesAt(group), role) && !held.some((row) => row.role === role && isSameGroup(row.group, group)))

  const person = linked.find((entry) => entry.id === personId)
  const own = person ? rolesOfLinkedPerson(person, linked, held, (row) => row.group) : held
  const isValid = (row: MembershipRow) => row.expires_at === null || Date.parse(row.expires_at) > Date.now()
  const visible = own.filter((row) => permitted(row.group, ACCESS_PERMISSIONS).length > 0)
  const trustGroups = await Promise.all(groups.filter((group) => visible.some((row) => isSameGroup(row.group, group))).map(async (group) => {
    const isManaged = permitted(group, [POLICY_MANAGE_PERMISSION[scopeLevelOf(group)]]).length > 0
    return isManaged && (await findDisabledModule(moduleStatusProvider, ['post.submit'], scopeOf(group))) === null ? [group] : []
  }))

  return PersonAccessSchema.parse({
    // Neben Geschwistern zaehlt bei einer ausgetretenen Person nur, was ihr selbst gehoert (wie in der Liste).
    hasAccess: (person?.hasLeft ? own : held).some(isValid),
    roles: visible.map((row) => {
      const capabilities = membershipCapabilities(rolesAt(row.group), toGrant(row))
      return { membershipId: row.id, ...place(row.group), role: row.role, expiresAt: row.expires_at, added: row.added_permissions ?? [], removed: row.removed_permissions ?? [], ...capabilities, changeableTo: capabilities.canChangeRole ? assignable(row.group) : [] }
    }),
    invitations: invitations.filter((row) => row.personId === personId && mayManageInvitation(permitted, row.group, row.invitation.role)).map((row) => row.invitation),
    // Ohne Konto laesst sich mit player.invite eine Spieler-Einladung verschicken; ein bestehendes
    // Konto direkt zuzuordnen braucht member.invite.
    grantable: groups.filter((group) => (permitted(group, ['member.invite']).length > 0 || (accountId === null && invitesPlayers(group))) && !isInviteBlocked(group))
      .map((group) => ({ ...place(group), roles: assignable(group).filter((role) => permitted(group, ['member.invite']).length > 0 || role === 'player') }))
      .filter((entry) => entry.roles.length > 0),
    trust: trustGroups.flat().map((group) => {
      const row = trust.find((entry) => isSameGroup(groupOf(entry), group))
      return { ...place(group), record: row ? { submitAllowed: row.submit_allowed, reviewRequirement: row.review_requirement, reason: row.reason, expiresAt: row.expires_at } : null }
    }),
  })
}

/** Ein Konto ohne Person im Verzeichnis. null heisst "unbekannt" und "keine sichtbare Aufgabe" zugleich. */
export async function loadAccountRecord(context: PeopleListContext, auth: { userId: string; accessToken: string }, organizationId: string, accountId: string): Promise<AccountRecord | null> {
  const { client, service } = context
  const access = await loadPersonAccess(context, auth, organizationId, { personId: null, accountId })
  if (!access || access.roles.length === 0) return null
  const [profile, account] = await Promise.all([
    service.from('profiles').select('display_name').eq('id', accountId).maybeSingle(),
    service.auth.admin.getUserById(accountId),
  ])
  if (profile.error) throw profile.error

  // Nur ein Vorschlag: ohne Adresse oder bei mehreren Personen mit derselben Adresse gibt es keinen.
  const email = account.data.user?.email
  let suggested: { id: string; first_name: string; last_name: string }[] = []
  if (email) {
    const people = await client.from('directory_people').select('id, first_name, last_name').eq('organization_id', organizationId)
      .is('profile_id', null).neq('status', 'left').ilike('email', email.replace(/[\\%_]/g, '\\$&'))
    if (people.error) throw people.error
    suggested = people.data
  }
  const [match] = suggested
  return AccountRecordSchema.parse({
    accountId, name: profile.data?.display_name ?? 'Unbekannt', access,
    suggestedPerson: match && suggested.length === 1 ? { id: match.id, name: `${match.first_name} ${match.last_name}` } : null,
  })
}
