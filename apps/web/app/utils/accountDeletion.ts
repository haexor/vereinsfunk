import type { AccountDeletionBlocker } from '@vereinsfunk/contracts'

/** Was vor dem Loeschen des Kontos zu tun ist, je Hindernis ein Satz. */
export function deletionBlockerText({ reason, organizationName }: AccountDeletionBlocker): string {
  const club = organizationName ?? 'deinem Verein'
  switch (reason) {
    case 'last_owner':
      return `Du bist der einzige Vereinsinhaber von ${club}. Bitte den Betreiber von Vereinsfunk, eine andere Person einzutragen.`
    case 'responsible_person':
      return `Du stehst im Impressum von ${club} als verantwortliche Person. Dort muss zuerst jemand anderes stehen.`
    case 'editorial_responsible':
      return `Du bist für einen Kanal von ${club} verantwortlich. Dort muss zuerst jemand anderes stehen.`
    case 'platform_admin':
      return 'Du verwaltest die Plattform. Gib diese Rolle zuerst ab.'
  }
}

export const deletionBlockerLinks: Record<AccountDeletionBlocker['reason'], { to: string; label: string }> = {
  last_owner: { to: '/impressum', label: 'Kontakt zum Betreiber' },
  responsible_person: { to: '/einstellungen/impressum', label: 'Zum Impressum' },
  editorial_responsible: { to: '/kanaele', label: 'Zu den Kanälen' },
  platform_admin: { to: '/plattform-admin', label: 'Zur Verwaltung' },
}
