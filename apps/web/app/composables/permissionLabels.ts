import type { Permission } from '@vereinsfunk/authorization'
import type { PermissionLock, ScopeLevel } from '@vereinsfunk/contracts'

// specs/009: Niemand sieht Schluessel wie 'post.approve'. Record<Permission, …> haelt die Liste vollstaendig.
export const permissionLabels: Record<Permission, string> = {
  'organization.manage': 'Verein verwalten',
  'department.manage': 'Abteilungen verwalten',
  'team.manage': 'Mannschaften verwalten',
  'member.invite': 'Mitglieder hinzufügen',
  'member.remove': 'Mitglieder entfernen',
  'player.invite': 'Spieler der Mannschaft einladen',
  'post.create': 'Beiträge anlegen',
  'post.edit': 'Beiträge bearbeiten',
  'post.submit': 'Beiträge zur Prüfung einreichen',
  'post.approve': 'Beiträge prüfen und freigeben',
  'post.publish': 'Beiträge veröffentlichen',
  'social_account.manage': 'Social-Media-Konten verwalten',
  'brand.manage': 'Marke bearbeiten',
  'analytics.view': 'Auswertung ansehen',
  'billing.manage': 'Tarif und Rechnungen verwalten',
  'directory.read': 'Mitgliederliste sehen',
  'integration.manage': 'Datenquellen verwalten',
  'fixture.manage': 'Spielplan pflegen',
  'event.manage': 'Termine pflegen',
  'consent.manage': 'Einwilligungen verwalten',
  'training.view': 'Trainings ansehen',
  'training.manage': 'Trainings planen',
  'playerboard.manage': 'PlayerBoard einrichten',
  'matchspace.view': 'Spielszenen ansehen',
  'matchspace.manage': 'Spielszenen bearbeiten',
  'matchspace.delete': 'Spielszenen löschen',
  'card.view': 'Karten ansehen',
  'card.manage': 'Karten bearbeiten',
}

export const adminLabels: Record<ScopeLevel, string> = { organization: 'Vereinsadmin', department: 'Abteilungsadmin', team: 'Mannschaftsadmin' }

/** Warum ein Schalter gesperrt ist, in einem Satz. */
export function lockText(lock: PermissionLock, moduleName: string): string {
  return {
    owner: 'Der Vereinsinhaber behält alle Rechte.',
    expired: 'Diese Aufgabe ist abgelaufen.',
    foreign_rights: 'Diese Person hat Rechte, die du selbst nicht hast.',
    module_off: `${moduleName} ist in dieser Gruppe nicht aktiv.`,
    not_held: 'Du hast dieses Recht selbst nicht.',
  }[lock]
}

/** Admin-Hinweis neben der Vorlage. Heisst schon die Vorlage so, zaehlt nur das Fehlen. */
export function adminMark(roleLabel: string, scope: ScopeLevel, isAdmin: boolean): string {
  if (roleLabel !== adminLabels[scope]) return isAdmin ? adminLabels[scope] : ''
  return isAdmin ? '' : 'ohne Admin-Rechte'
}
