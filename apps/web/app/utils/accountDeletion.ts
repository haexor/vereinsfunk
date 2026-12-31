import { hasPermission, type Permission } from '@vereinsfunk/authorization'
import type { AccountDeletionBlocker } from '@vereinsfunk/contracts'
import { withScope, type ActiveScope } from '../composables/useScope'
import type { SessionScope } from '../composables/useSession'

export interface DeletionStep { text: string; link?: { to: string; label: string } }

/** Wo im Verein die Person das Recht hat: vereinsweit, sonst in ihrer ersten Abteilung damit. */
function scopeWith(permission: Permission, organizationId: string | null, scopes: readonly SessionScope[]): ActiveScope | null {
  const organization = scopes.find((item) => item.organizationId === organizationId)
  if (!organization) return null
  const base = { organizationId: organization.organizationId, teamId: null }
  if (hasPermission(organization.organizationRoles, permission)) return { ...base, departmentId: null }
  const department = organization.departments.find((item) => hasPermission(item.roles, permission))
  return department ? { ...base, departmentId: department.id } : null
}

/** Was vor dem Loeschen des Kontos zu tun ist. Einen Link gibt es nur dorthin, wo die Person es selbst aendern darf. */
export function deletionStep({ reason, organizationId, organizationName }: AccountDeletionBlocker, scopes: readonly SessionScope[]): DeletionStep {
  const club = organizationName ?? 'deinem Verein'
  const handover = (duty: string, permission: Permission, path: string, label: string): DeletionStep => {
    const scope = scopeWith(permission, organizationId, scopes)
    if (!scope) return { text: `${duty} Bitte die Vereinsverwaltung, jemand anderen einzutragen.` }
    // Das Hindernis nennt den Kanal nicht: Er kann auch einer anderen Abteilung gehoeren.
    const fallback = scope.departmentId ? ' Kannst du das nicht selbst ändern, bitte die Vereinsverwaltung.' : ''
    return { text: `${duty} Dort muss zuerst jemand anderes stehen.${fallback}`, link: { to: withScope(path, scope), label } }
  }
  switch (reason) {
    case 'last_owner':
      return {
        text: `Du bist der einzige Vereinsinhaber von ${club}. Bitte den Betreiber von Vereinsfunk, eine andere Person einzutragen.`,
        link: { to: '/impressum', label: 'Kontakt zum Betreiber' },
      }
    case 'responsible_person':
      return handover(`Du stehst im Impressum von ${club} als verantwortliche Person.`, 'organization.manage', '/einstellungen/impressum', 'Zum Impressum')
    case 'editorial_responsible':
      return handover(`Du bist für einen Kanal von ${club} verantwortlich.`, 'social_account.manage', '/kanaele', 'Zu den Kanälen')
    case 'platform_admin':
      return { text: 'Du verwaltest die Plattform. Gib diese Rolle zuerst ab.', link: { to: '/plattform-admin', label: 'Zur Verwaltung' } }
  }
}
