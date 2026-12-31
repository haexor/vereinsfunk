import type { Invitation, PersonAccess, ReviewRequirement, ScopeLevel } from '@vereinsfunk/contracts'
import { roleLabels } from '../composables/roleLabels'
import type { SessionScope } from '../composables/useSession'
import { localDateKey } from './memberDates'
import { groupsForNewPerson } from './peopleList'

// Plan 061: der Zugang einer Person in Worten, ohne Netz und ohne Vue.

export const isExpired = (expiresAt: string | null) => expiresAt !== null && Date.parse(expiresAt) <= Date.now()

export function accessSummary(access: PersonAccess, { hasAccount, hasLeft }: { hasAccount: boolean; hasLeft: boolean }): { title: string; text: string } {
  if (access.hasAccess) {
    if (hasLeft) return { title: 'Hat noch Zugang', text: 'Die Person ist ausgetreten. Entziehe ihr die Aufgaben, wenn sie nicht mehr mitarbeitet.' }
    return { title: 'Hat Zugang', text: access.roles.length ? '' : 'Aufgaben gibt es nur in anderen Gruppen.' }
  }
  // Vor der offenen Einladung: Die Datenbank nimmt sie nach dem Austritt nicht mehr an.
  if (hasLeft) return { title: 'Kein Zugang', text: access.invitations.length ? 'Die Person ist ausgetreten. Die offene Einladung gilt nicht mehr, du kannst sie zurückziehen.' : '' }
  if (access.invitations.length) return { title: 'Eingeladen', text: 'Der Zugang beginnt, sobald die Person die Einladung annimmt.' }
  if (access.roles.length) return { title: 'Kein Zugang', text: 'Die Frist ist abgelaufen.' }
  return { title: 'Kein Zugang', text: hasAccount ? 'Das Konto ist verbunden, hat aber keine Aufgabe.' : 'Die Person kann sich nicht anmelden. Für Fotos ist das nicht nötig.' }
}

export function placeLabel(organization: SessionScope | null, scope: ScopeLevel, scopeId: string): string {
  if (!organization) return ''
  const value = scope === 'organization' ? 'organization' : `${scope}:${scopeId}`
  return groupsForNewPerson(organization, () => true).find((group) => group.value === value)?.label ?? ''
}

const dayIn = (at: string, timeZone: string) => new Date(at).toLocaleDateString('de-DE', { timeZone })
export function expiryText(expiresAt: string | null, timeZone: string): string | null {
  if (expiresAt === null) return null
  return `${isExpired(expiresAt) ? 'abgelaufen am' : 'bis'} ${dayIn(expiresAt, timeZone)}`
}

export function invitationLine(invitation: Invitation, organization: SessionScope | null, timeZone: string): string {
  const place = invitation.teamId ? placeLabel(organization, 'team', invitation.teamId)
    : invitation.departmentId ? placeLabel(organization, 'department', invitation.departmentId) : placeLabel(organization, 'organization', invitation.organizationId)
  return [roleLabels[invitation.role], place, `gilt bis ${dayIn(invitation.expiresAt, timeZone)}`].filter(Boolean).join(' · ')
}

/** Vorauswahl beim Vergeben: die Gruppe der Person, sonst die erste, in der es geht. */
export function startPlace(grantable: PersonAccess['grantable'], ownGroupId: string | null): string {
  return (grantable.find((entry) => entry.scopeId === ownGroupId) ?? grantable[0])?.scopeId ?? ''
}

export interface TrustValues { submitAllowed: boolean; reviewRequirement: ReviewRequirement; reason: string; expiry: string }
type TrustRecord = PersonAccess['trust'][number]['record']
export function trustValues(record: TrustRecord, timeZone: string): TrustValues {
  return {
    submitAllowed: record?.submitAllowed ?? true, reviewRequirement: record?.reviewRequirement ?? 'inherit', reason: record?.reason ?? '',
    expiry: record?.expiresAt ? localDateKey(new Date(record.expiresAt), timeZone) : '',
  }
}
export function trustChanged(record: TrustRecord, values: TrustValues, timeZone: string): boolean {
  const before = trustValues(record, timeZone)
  return (Object.keys(before) as (keyof TrustValues)[]).some((key) => before[key] !== values[key])
}

const ERRORS: Readonly<Record<string, string>> = {
  forbidden: 'Dafür fehlt dir die Berechtigung in dieser Gruppe.',
  invite_not_allowed: 'In dieser Gruppe ist das Vergeben von Zugängen abgeschaltet.',
  already_a_member: 'Diese Aufgabe gibt es dort schon.',
  invitation_already_open: 'An diese Adresse ist für diese Gruppe schon eine Einladung offen.',
  resend_limit_reached: 'An diese Adresse gingen schon zu viele Einladungen.',
  resend_rate_limited: 'An diese Adresse ging gerade erst eine Einladung. Bitte warte eine Stunde.',
  platform_admin_cannot_hold_membership: 'Dieses Konto verwaltet die Plattform und kann keine Aufgabe im Verein haben.',
  cannot_remove_last_owner: 'Der Verein braucht mindestens eine Person, die ihn führt.',
  responsible_person_cannot_be_removed: 'Diese Person steht im Impressum. Trage dort zuerst jemand anderen ein.',
  editorial_responsible_cannot_be_removed: 'Diese Person ist für einen Kanal verantwortlich. Trage dort zuerst jemand anderen ein.',
  person_left: 'Diese Person ist ausgetreten.',
  account_has_person: 'Dieses Konto gehört schon zu einer anderen Person.',
  person_has_account: 'Diese Person hat schon ein Konto.',
  account_not_found: 'Zu dieser Adresse gibt es in deinen Gruppen kein Konto.',
  user_not_a_member: 'Regeln für Beiträge brauchen eine Aufgabe, die noch gilt.',
  not_found: 'Das gibt es nicht mehr. Bitte lade die Seite neu.',
}
export const accessErrorMessage = (code: string | undefined, fallback: string) => (code !== undefined && ERRORS[code]) || fallback
