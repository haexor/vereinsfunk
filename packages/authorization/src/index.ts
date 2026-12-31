export const permissions = [
  'organization.manage',
  'department.manage',
  'team.manage',
  'member.invite',
  'member.remove',
  // specs/008: Spieler der eigenen Mannschaft einladen, ohne Mitglieder zu verwalten.
  'player.invite',
  'post.create',
  'post.edit',
  'post.submit',
  'post.approve',
  'post.publish',
  'social_account.manage',
  'brand.manage',
  'analytics.view',
  'billing.manage',
  'directory.read',
  'integration.manage',
  'fixture.manage',
  'event.manage',
  'consent.manage',
  // Paket 052: Modul PlayerBoard.
  'training.view',
  'training.manage',
  'playerboard.manage',
  // specs/007: Modul Matchspace.
  'matchspace.view',
  'matchspace.manage',
  'matchspace.delete',
  // specs/012: Modul Card Creator.
  'card.view',
  'card.manage',
] as const

export type Permission = (typeof permissions)[number]
export type Role =
  | 'organization_owner'
  | 'organization_admin'
  | 'social_manager'
  | 'billing_admin'
  | 'organization_viewer'
  | 'department_admin'
  | 'editor'
  | 'approver'
  | 'contributor'
  | 'viewer'
  | 'team_manager'
  | 'player'

const allPermissions = new Set<Permission>(permissions)

export const rolePermissions: Readonly<Record<Role, ReadonlySet<Permission>>> = {
  organization_owner: allPermissions,
  organization_admin: new Set(permissions.filter((permission) => permission !== 'billing.manage')),
  social_manager: new Set([
    'post.create',
    'post.edit',
    'post.submit',
    'post.approve',
    'post.publish',
    'social_account.manage',
    'analytics.view',
  ]),
  billing_admin: new Set(['billing.manage', 'analytics.view']),
  organization_viewer: new Set(['analytics.view']),
  department_admin: new Set([
    'department.manage',
    'team.manage',
    'member.invite',
    'member.remove',
    'player.invite',
    'post.create',
    'post.edit',
    'post.submit',
    'post.approve',
    'post.publish',
    // Paket 012: ohne dies gaebe es keine Rolle, die ausschliesslich die eigene Abteilung
    // verwaltet, aber deren Kanaele bespielen darf -- social_manager ist eine Vereinsrolle,
    // department_admin die einzige abteilungsscoped Verwaltungsrolle.
    'social_account.manage',
    // Paket 013: eigenes Abteilungsbranding verwalten (Logo, Farben, Schriften).
    'brand.manage',
    'analytics.view',
    // Paket 014: Mitgliederverzeichnis der eigenen Abteilung lesen, eigene Integrationsquellen
    // verwalten (integration_sources kennt keine Team-Ebene, deshalb nur hier, nicht bei team_manager).
    'directory.read',
    'integration.manage',
    // Paket 019: Spielplaene/Veranstaltungen der eigenen Abteilung verwalten (seit Plan 062 traegt
    // auch team_manager fuer die eigene Mannschaft ein).
    'fixture.manage',
    'event.manage',
    // Paket 015: Einwilligungen betreffen Elternkontakt und Rechtsnachweise, dieselbe
    // Sensitivitaet wie der Elternkontakt aus Paket 014 -- ebenfalls nicht bei team_manager.
    'consent.manage',
    // Paket 052: PlayerBoard aller Mannschaften der Abteilung (Jugendleitung).
    'training.view',
    'training.manage',
    'playerboard.manage',
    // specs/007: Matchspace aller Mannschaften der Abteilung.
    'matchspace.view',
    'matchspace.manage',
    'matchspace.delete',
    // specs/012: Karten aller Mannschaften der Abteilung.
    'card.view',
    'card.manage',
  ]),
  editor: new Set(['post.create', 'post.edit', 'post.submit', 'analytics.view']),
  approver: new Set(['post.approve', 'analytics.view']),
  contributor: new Set(['post.create', 'post.submit']),
  viewer: new Set(['analytics.view']),
  team_manager: new Set([
    'post.create',
    'post.edit',
    'post.submit',
    'analytics.view',
    // specs/008: Mitgliederverwaltung ist ein Zusatz (Mannschaftsadmin), kein Teil der Vorlage.
    'player.invite',
    // Paket 013: eigenes Mannschaftsbranding verwalten.
    'brand.manage',
    // Paket 014: Mitgliederverzeichnis der eigenen Mannschaft lesen.
    'directory.read',
    // Paket 052: Trainer der Mannschaft -- Kader, Trainings, Punkte, Fotos, Einstellungen.
    'training.view',
    'training.manage',
    'playerboard.manage',
    // Plan 062: Spiele und Termine der eigenen Mannschaft von Hand eintragen.
    'fixture.manage',
    'event.manage',
    // specs/007: Spiele der eigenen Mannschaft in 3D.
    'matchspace.view',
    'matchspace.manage',
    'matchspace.delete',
    // specs/012: Karten der eigenen Mannschaft.
    'card.view',
    'card.manage',
  ]),
  // Paket 052: sieht gespeicherte Trainings, Punkte und Rangliste der eigenen Mannschaft.
  player: new Set(['training.view', 'matchspace.view', 'card.view']),
}

// Paket 051: jede Permission gehoert genau einem Modul oder dem Rahmen ('core'). requirePermission
// prueft damit zusaetzlich, ob das Modul im Ziel-Scope aktiv ist. Die Modulschluessel spiegeln
// public.app_module (Migration 2026100602_app_modules.sql) und appModules in packages/domain --
// dieses Paket haengt bewusst von keinem anderen ab, ein Test in apps/api haelt die Listen
// deckungsgleich. Record<Permission, ...> erzwingt zur Kompilierzeit, dass keine Permission fehlt.
export type PermissionModule = 'core' | 'social_media' | 'playerboard' | 'matchspace' | 'card_creator'
export const permissionModule: Readonly<Record<Permission, PermissionModule>> = {
  'organization.manage': 'core',
  'department.manage': 'core',
  'team.manage': 'core',
  'member.invite': 'core',
  'member.remove': 'core',
  'player.invite': 'core',
  'brand.manage': 'core',
  'billing.manage': 'core',
  'directory.read': 'core',
  'integration.manage': 'core',
  'fixture.manage': 'core',
  'event.manage': 'core',
  'consent.manage': 'core',
  'post.create': 'social_media',
  'post.edit': 'social_media',
  'post.submit': 'social_media',
  'post.approve': 'social_media',
  'post.publish': 'social_media',
  'social_account.manage': 'social_media',
  'analytics.view': 'social_media',
  'training.view': 'playerboard',
  'training.manage': 'playerboard',
  'playerboard.manage': 'playerboard',
  'matchspace.view': 'matchspace',
  'matchspace.manage': 'matchspace',
  'matchspace.delete': 'matchspace',
  'card.view': 'card_creator',
  'card.manage': 'card_creator',
}

// specs/008: eine Zuteilung ist eine Rolle (Vorlage), ggf. mit einzelnen Zusaetzen und Abzuegen.
// Unveraenderte Zuteilungen bleiben der blosse Rollenname. Gespiegelt in authz.membership_permissions.
export interface AdjustedRole {
  role: Role
  added: readonly Permission[]
  removed: readonly Permission[]
}
export type Grant = Role | AdjustedRole

export function roleOf(grant: Grant): Role {
  return typeof grant === 'string' ? grant : grant.role
}

export function grantedPermissions(grant: Grant): ReadonlySet<Permission> {
  if (typeof grant === 'string') return rolePermissions[grant]
  return new Set([...rolePermissions[grant.role], ...grant.added].filter((permission) => !grant.removed.includes(permission)))
}

export function hasPermission(grants: readonly Grant[], permission: Permission): boolean {
  return grants.some((grant) => grantedPermissions(grant).has(permission))
}

// Vergeben darf man nur, was man im Zielscope selbst hat; organization_owner ist nie ueber diesen Weg
// vergebbar. actorGrants muss bereits auf den Zielscope beschraenkt sein (rolesForScope in
// apps/api/src/auth.ts). Gespiegelt in authz.can_assign_role.
export function canAssignRole(actorGrants: readonly Grant[], role: Role): boolean {
  if (role === 'organization_owner') return false
  return [...rolePermissions[role]].every((permission) => hasPermission(actorGrants, permission))
}

// Entfernen, Herabstufen und Anpassen zaehlen die wirksamen Rechte der betroffenen Zuteilung.
// billing.manage zaehlt nicht, damit die Vereinsverwaltung die Abrechnungsrolle entfernen kann --
// ausser beim Inhaber. Gespiegelt in authz.can_remove_role.
export function canRemoveRole(actorGrants: readonly Grant[], target: Grant): boolean {
  return [...grantedPermissions(target)]
    .filter((permission) => permission !== 'billing.manage' || roleOf(target) === 'organization_owner')
    .every((permission) => hasPermission(actorGrants, permission))
}

const ADMIN_PAIR: readonly Permission[] = ['member.invite', 'member.remove']
/** Die Erlaubnis, Mitglieder zu verwalten und Rechte zu vergeben (specs/008). */
export const adminPermissions = ADMIN_PAIR

/** Zusaetze und Abzuege, nachdem die Rechte ein- oder ausgeschaltet sind. */
export function withPermission(grant: AdjustedRole, changed: readonly Permission[], on: boolean): { added: Permission[]; removed: Permission[] } {
  const template = rolePermissions[grant.role]
  const added = grant.added.filter((permission) => !changed.includes(permission))
  const removed = grant.removed.filter((permission) => !changed.includes(permission))
  for (const permission of changed) {
    if (on && !template.has(permission)) added.push(permission)
    if (!on && template.has(permission)) removed.push(permission)
  }
  return { added, removed }
}

/** Weicht die Zuteilung von ihrer Vorlage ab? Das Admin-Paar als Zusatz zaehlt nicht, es wird eigens gezeigt. */
export function isAdjusted(added: readonly string[], removed: readonly string[]): boolean {
  return removed.length > 0 || added.some((permission) => !(ADMIN_PAIR as readonly string[]).includes(permission))
}
