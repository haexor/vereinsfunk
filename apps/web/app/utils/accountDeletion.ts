import type { Permission } from '@vereinsfunk/authorization'
import type { AccountDeletionBlocker } from '@vereinsfunk/contracts'
import { withScope } from '../composables/useScope'

type Can = (permission: Permission, organizationId: string) => boolean
export interface DeletionStep { text: string; link?: { to: string; label: string } }

/** Was vor dem Loeschen des Kontos zu tun ist. Einen Link gibt es nur dorthin, wo die Person es selbst aendern darf. */
export function deletionStep({ reason, organizationId, organizationName }: AccountDeletionBlocker, can: Can): DeletionStep {
  const club = organizationName ?? 'deinem Verein'
  // Nur vereinsweit: Wem der Kanal gehoert, sagt das Hindernis nicht.
  const handover = (duty: string, permission: Permission, path: string, label: string): DeletionStep =>
    organizationId && can(permission, organizationId)
      ? { text: `${duty} Dort muss zuerst jemand anderes stehen.`, link: { to: withScope(path, { organizationId, departmentId: null, teamId: null }), label } }
      : { text: `${duty} Bitte die Vereinsverwaltung, jemand anderen einzutragen.` }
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
