import { hasPermission, type Permission } from '@vereinsfunk/authorization'
import type { AccountDeletionBlocker } from '@vereinsfunk/contracts'
import { withScope } from '../composables/useScope'
import type { SessionScope } from '../composables/useSession'

export interface DeletionStep { text: string; link?: { to: string; label: string } }

/** Was vor dem Loeschen des Kontos zu tun ist. Einen Link gibt es nur dorthin, wo die Person es selbst aendern darf. */
export function deletionStep({ reason, organizationId, organizationName, departmentId, departmentName }: AccountDeletionBlocker, scopes: readonly SessionScope[]): DeletionStep {
  const club = organizationName ?? 'deinem Verein'
  const organization = scopes.find((item) => item.organizationId === organizationId)
  const department = organization?.departments.find((item) => item.id === departmentId)
  const handover = (duty: string, permission: Permission, path: string, label: string): DeletionStep => {
    const isClubWide = hasPermission(organization?.organizationRoles ?? [], permission)
    if (!organization || !(isClubWide || hasPermission(department?.roles ?? [], permission))) return { text: `${duty} Bitte die Vereinsverwaltung, jemand anderen einzutragen.` }
    const scope = { organizationId: organization.organizationId, departmentId: isClubWide ? null : departmentId, teamId: null }
    return { text: `${duty} Dort muss zuerst jemand anderes stehen.`, link: { to: withScope(path, scope), label } }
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
      return handover(`Du bist für einen Kanal von ${club}${departmentName ? ` (${departmentName})` : ''} verantwortlich.`, 'social_account.manage', '/kanaele', 'Zu den Kanälen')
    case 'platform_admin':
      return { text: 'Du verwaltest die Plattform. Gib diese Rolle zuerst ab.', link: { to: '/plattform-admin', label: 'Zur Verwaltung' } }
  }
}
