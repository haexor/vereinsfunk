import { IdCard, Megaphone, Rotate3d, Trophy } from '@lucide/vue'
import {
  hasPermission,
  permissionModule,
  permissions,
  type Permission,
  type Grant,
} from '@vereinsfunk/authorization'
import type { AppModule, ModuleBlockSource, ScopeLevel, ScopeModules } from '@vereinsfunk/contracts'
import type { Component } from 'vue'
import { unavailableModules } from './moduleOffer'

// Paket 051, PR 3: die Oberflaeche als Rahmen. Jedes Modul bringt seine Navigation und seine
// Routen mit; die Shell zeigt nur, was im aktiven Arbeitsbereich wirksam ist. Gespiegelt zu
// public.app_module / AppModuleSchema -- registry.test.ts haelt beide deckungsgleich.
//
// Die URLs des Social-Media-Moduls bleiben bewusst ohne Praefix (/beitraege, /erstellen, ...),
// damit keine Lesezeichen sterben. Neue Module bekommen ein eigenes Praefix (/playerboard/...).

export interface ModuleNavItem {
  label: string
  to: string
  // Mindestens eines dieser Rechte ist fuer die Seite erforderlich.
  permissions: readonly Permission[]
  // Rechte muessen am aktiven Arbeitsbereich gelten statt nur auf irgendeiner Ebene.
  activeScopeOnly?: boolean
  // Ausnahme davon: Diese Rechte reichen auf irgendeiner Ebene, weil die Seite auch Untergruppen zeigt.
  anyScopePermissions?: readonly Permission[]
  // Die Seite kennt keine Mannschaftsebene; im Arbeitsbereich einer Mannschaft bearbeitete sie die Abteilung.
  notForTeams?: boolean
}

export interface AppModuleDefinition {
  key: AppModule
  label: string
  icon: Component
  // Arbeitsseiten.
  navigation: readonly ModuleNavItem[]
  // Einstellungen des Moduls.
  managementNavigation: readonly ModuleNavItem[]
  // Weitere Routen ohne Navigationseintrag (z. B. /erstellen).
  extraRoutes: readonly string[]
}

export const appModuleRegistry: Readonly<Record<AppModule, AppModuleDefinition>> = {
  social_media: {
    key: 'social_media',
    label: 'Social Media',
    icon: Megaphone,
    navigation: [
      { label: 'Assistent', to: '/assistent', permissions: ['post.create'], activeScopeOnly: true },
      {
        label: 'Beiträge',
        to: '/beitraege',
        permissions: ['post.create', 'post.edit', 'post.submit', 'post.approve', 'post.publish'],
        activeScopeOnly: true,
        anyScopePermissions: ['post.approve'],
      },
      { label: 'Auswertung', to: '/auswertung', permissions: ['analytics.view'], activeScopeOnly: true },
    ],
    managementNavigation: [
      { label: 'Kanäle', to: '/kanaele', permissions: ['social_account.manage'] },
      { label: 'Bildstil', to: '/bildstil', permissions: ['brand.manage'], activeScopeOnly: true, notForTeams: true },
      { label: 'Bildkomposition', to: '/bildkomposition', permissions: ['brand.manage'], activeScopeOnly: true },
      { label: 'Stilprofile', to: '/stilprofile', permissions: ['post.create'], activeScopeOnly: true },
      { label: 'Textbausteine', to: '/textbausteine', permissions: ['post.create'], activeScopeOnly: true, notForTeams: true },
    ],
    // /freigaben leitet auf /beitraege weiter; alte Links bleiben gueltig.
    extraRoutes: ['/erstellen', '/freigaben'],
  },
  playerboard: {
    key: 'playerboard',
    label: 'PlayerBoard',
    icon: Trophy,
    // Paket 052: Rangliste fuer alle (PR 4), Trainings und Kader fuer Trainer (PR 3).
    navigation: [
      { label: 'Rangliste', to: '/playerboard', permissions: ['training.view'] },
      { label: 'Trainings', to: '/playerboard/trainings', permissions: ['training.view'] },
      { label: 'Alle Spiele', to: '/playerboard/spiele', permissions: ['training.view'] },
      // Spec 002: Nachbau von Veos Analytics Studio fuer die Saison der Mannschaft.
      {
        label: 'Saison-Auswertung',
        to: '/playerboard/analytics',
        permissions: ['training.view'],
      },
      { label: 'Kader', to: '/playerboard/kader', permissions: ['training.view'] },
    ],
    managementNavigation: [
      {
        label: 'Kategorien',
        to: '/playerboard/kategorien',
        permissions: ['playerboard.manage'],
      },
      {
        label: 'Veo',
        to: '/playerboard/veo',
        permissions: ['playerboard.manage'],
      },
      {
        label: 'Allgemein',
        to: '/playerboard/einstellungen',
        permissions: ['playerboard.manage'],
      },
    ],
    extraRoutes: [],
  },
  matchspace: {
    key: 'matchspace',
    label: 'Matchspace',
    icon: Rotate3d,
    // specs/007: fertige Spiele in 3D ansehen.
    navigation: [{ label: 'Spiele', to: '/matchspace/spiele', permissions: ['matchspace.view'] }],
    managementNavigation: [],
    extraRoutes: [],
  },
  card_creator: {
    key: 'card_creator',
    label: 'Card Creator',
    icon: IdCard,
    // specs/012: Sammelkarten einer Mannschaft.
    navigation: [{ label: 'Karten', to: '/card-creator', permissions: ['card.view', 'card.manage'] }],
    managementNavigation: [],
    extraRoutes: [],
  },
}

export const appModuleOrder: readonly AppModule[] = ['social_media', 'playerboard', 'matchspace', 'card_creator']

function routesOf(definition: AppModuleDefinition): string[] {
  return [...definition.navigation, ...definition.managementNavigation]
    .map((item) => item.to)
    .concat(definition.extraRoutes)
}

// Zu welchem Modul gehoert ein Pfad? Exakter Treffer oder Unterpfad (/playerboard/...), nie ein
// blosses Praefix -- /beitraege-archiv gehoerte sonst zu /beitraege.
export function moduleForPath(path: string): AppModule | null {
  for (const module of appModuleOrder) {
    if (
      routesOf(appModuleRegistry[module]).some(
        (route) => path === route || path.startsWith(`${route}/`),
      )
    )
      return module
  }
  return null
}

// Der Eintrag der Modulliste fuer den aktiven Arbeitsbereich (Verein, Abteilung oder Mannschaft).
export function scopeModulesFor(
  entries: readonly ScopeModules[],
  scope: { organizationId: string; departmentId: string | null; teamId?: string | null },
): ScopeModules | null {
  if (scope.teamId)
    return entries.find((entry) => entry.scope === 'team' && entry.scopeId === scope.teamId) ?? null
  if (scope.departmentId)
    return (
      entries.find(
        (entry) => entry.scope === 'department' && entry.scopeId === scope.departmentId,
      ) ?? null
    )
  return (
    entries.find(
      (entry) => entry.scope === 'organization' && entry.scopeId === scope.organizationId,
    ) ?? null
  )
}

// --- Paket 055: Sichtbarkeit je Person ----------------------------------------------------------

// Was die Auswertung aus der Sitzung braucht (SessionScope aus useSession()).
export interface MembershipScopeLike {
  organizationId: string
  organizationRoles: readonly Grant[]
  departments: readonly {
    id: string
    roles: readonly Grant[]
    teams: readonly { id: string; roles: readonly Grant[] }[]
  }[]
}

// Eine Ebene im Arbeitsbereich, auf der die Person eine eigene Rolle hat. roles enthaelt wie bei
// useCan() auch die Rollen der Ebenen darueber.
export interface AnchorScope {
  scope: ScopeLevel
  scopeId: string
  roles: readonly Grant[]
}

/**
 * Ankerebenen der Person im Arbeitsbereich: Verein (mit Vereinsrolle), Abteilungen mit eigener
 * Rolle (im Arbeitsbereich einer Abteilung auch ueber eine Vereinsrolle) und Mannschaften mit
 * eigener Rolle. Ist eine Mannschaft der Arbeitsbereich, zaehlt nur sie, fuer die Leitung darueber
 * auch ohne eigene Rolle darin.
 */
export function anchorScopes(
  membership: MembershipScopeLike | null,
  active: { organizationId: string; departmentId: string | null; teamId?: string | null },
): AnchorScope[] {
  if (!membership || membership.organizationId !== active.organizationId) return []
  const anchors: AnchorScope[] = []
  const organizationRoles = membership.organizationRoles
  if (!active.departmentId && organizationRoles.length > 0) {
    anchors.push({
      scope: 'organization',
      scopeId: membership.organizationId,
      roles: organizationRoles,
    })
  }
  const departments = active.departmentId
    ? membership.departments.filter((department) => department.id === active.departmentId)
    : membership.departments
  for (const department of departments) {
    const departmentRoles = [...organizationRoles, ...department.roles]
    const ownRoles = active.departmentId ? departmentRoles : department.roles
    if (ownRoles.length > 0 && !active.teamId)
      anchors.push({ scope: 'department', scopeId: department.id, roles: departmentRoles })
    for (const team of department.teams) {
      // Die Leitung darueber kann eine Mannschaft auch ohne eigene Rolle darin waehlen.
      const isLedChoice = team.id === active.teamId && departmentRoles.length > 0
      if (isLedChoice || (team.roles.length > 0 && (!active.teamId || team.id === active.teamId)))
        anchors.push({
          scope: 'team',
          scopeId: team.id,
          roles: [...departmentRoles, ...team.roles],
        })
    }
  }
  return anchors
}

/** Hat eine der Rollen ein Recht, das zu diesem Modul gehoert? */
function hasModulePermission(roles: readonly Grant[], module: AppModule): boolean {
  return permissions.some(
    (permission) => permissionModule[permission] === module && hasPermission(roles, permission),
  )
}

/** Wirkt das Modul auf der Ankerebene? Unbekannte Modulliste oder fehlender Eintrag: ja (fail open, wie 051). */
function moduleActiveAt(
  entries: readonly ScopeModules[] | null,
  anchor: AnchorScope,
  module: AppModule,
): boolean {
  const entry = entries?.find(
    (item) => item.scope === anchor.scope && item.scopeId === anchor.scopeId,
  )
  if (!entry) return true
  return entry.modules.some((state) => state.module === module && state.enabled)
}

export type ModuleAvailability = 'visible' | 'disabled' | 'no_access'

/**
 * Sichtbarkeit eines Moduls fuer eine Person: sichtbar, wenn es auf einer Ankerebene wirkt und sie
 * dort ein Recht des Moduls hat; "disabled", wenn sie Rechte haette, das Modul aber auf keiner ihrer
 * Ankerebenen wirkt (explanation ist dann der Eintrag der ersten solchen Ebene); sonst "no_access".
 */
export function moduleAvailability(
  entries: readonly ScopeModules[] | null,
  anchors: readonly AnchorScope[],
  module: AppModule,
): { state: ModuleAvailability; explanation: ScopeModules | null } {
  const permitted = anchors.filter((anchor) => hasModulePermission(anchor.roles, module))
  if (permitted.length === 0 || unavailableModules(entries).includes(module)) return { state: 'no_access', explanation: null }
  if (permitted.some((anchor) => moduleActiveAt(entries, anchor, module)))
    return { state: 'visible', explanation: null }
  const first = permitted[0]!
  return {
    state: 'disabled',
    explanation:
      entries?.find((item) => item.scope === first.scope && item.scopeId === first.scopeId) ?? null,
  }
}

/** Darf die Person die Aktion irgendwo im Arbeitsbereich ausfuehren, wo das Modul des Rechts wirkt? */
export function canUsePermission(
  entries: readonly ScopeModules[] | null,
  anchors: readonly AnchorScope[],
  permission: Permission,
): boolean {
  const module = permissionModule[permission]
  return anchors.some(
    (anchor) =>
      hasPermission(anchor.roles, permission) &&
      (module === 'core' || moduleActiveAt(entries, anchor, module)),
  )
}

/**
 * Prüft ein Recht am aktiven Arbeitsbereich (Verein, Abteilung oder Mannschaft). Das braucht die Oberfläche für
 * Aktionen, deren API-Ziel genau dieser Scope ist: Ein Team-Recht darf auf den anderen Ebenen nicht versehentlich
 * einen organisations- oder abteilungsweiten Erstell-Link einblenden.
 */
export function canUsePermissionAtScope(
  entries: readonly ScopeModules[] | null,
  anchors: readonly AnchorScope[],
  active: { organizationId: string; departmentId: string | null; teamId?: string | null },
  permission: Permission,
): boolean {
  const target = active.teamId
    ? { scope: 'team' as const, scopeId: active.teamId }
    : active.departmentId
      ? { scope: 'department' as const, scopeId: active.departmentId }
      : { scope: 'organization' as const, scopeId: active.organizationId }
  const anchor = anchors.find(
    (candidate) => candidate.scope === target.scope && candidate.scopeId === target.scopeId,
  )
  if (!anchor || !hasPermission(anchor.roles, permission)) return false
  const module = permissionModule[permission]
  return module === 'core' || moduleActiveAt(entries, anchor, module)
}

// --- Module einer Gruppe ----------------------------------------------------------------------

// Die drei Zustaende aus GroupRules.vue, auf Module uebertragen:
//   * aktiv/geerbt: wirksam, die Ebene hat keine eigene Auswahl (own = null);
//   * aktiv/gewaehlt: wirksam und in der eigenen Auswahl;
//   * abgewaehlt: auf DIESER Ebene abgewaehlt -- hier wieder einschaltbar;
//   * gesperrt: oben aus (Tarif oder hoehere Ebene) -- hier nicht einschaltbar.
export type ModuleToggleState = 'inherited' | 'selected' | 'deselected' | 'locked'

const levelRank: Record<ModuleBlockSource, number> = {
  plan: 0,
  organization: 1,
  department: 2,
  team: 3,
}

export function moduleToggleState(entry: ScopeModules, module: AppModule): ModuleToggleState {
  const state = entry.modules.find((item) => item.module === module)
  if (!state) return 'locked'
  if (state.enabled) return entry.own === null ? 'inherited' : 'selected'
  // Ausgeschlossen auf einer Ebene oberhalb (oder im Tarif) -> gesperrt; auf dieser Ebene -> abgewaehlt.
  return state.blockedBy !== null && levelRank[state.blockedBy] < levelRank[entry.scope]
    ? 'locked'
    : 'deselected'
}

// Die neue eigene Auswahl, wenn ein Modul auf dieser Ebene ein- oder ausgeschaltet wird. Aus
// "erben" wird beim ersten Abwaehlen eine explizite Liste der Module, die oben aktiv sind.
export function nextModuleSelection(
  entry: ScopeModules,
  module: AppModule,
  enable: boolean,
): AppModule[] {
  const availableAbove = entry.modules
    .filter(
      (state) =>
        state.enabled ||
        (state.blockedBy !== null && levelRank[state.blockedBy] >= levelRank[entry.scope]),
    )
    .map((state) => state.module)
  const base = entry.own ?? availableAbove
  const next = enable ? [...new Set([...base, module])] : base.filter((item) => item !== module)
  return appModuleOrder.filter((item) => next.includes(item))
}

export function blockedByLabel(source: ModuleBlockSource | null, scope: ScopeLevel): string {
  switch (source) {
    case 'plan':
      return 'nicht im Tarif enthalten'
    case 'organization':
      return scope === 'organization' ? 'für den Verein abgewählt' : 'vom Verein abgeschaltet'
    case 'department':
      return scope === 'department'
        ? 'für diese Abteilung abgewählt'
        : 'von der Abteilung abgeschaltet'
    case 'team':
      return 'für diese Mannschaft abgewählt'
    default:
      return ''
  }
}

// Wer eine Sperre aufheben kann -- fuer die Erklaerseite einer inaktiven Modulroute.
export function responsibleForBlock(source: ModuleBlockSource | null): string {
  switch (source) {
    case 'plan':
      return 'die Vereinsverwaltung über den Tarif'
    case 'organization':
      return 'die Vereinsverwaltung'
    case 'department':
      return 'die Abteilungsleitung'
    case 'team':
      return 'die Mannschaftsleitung'
    default:
      return 'die Vereinsverwaltung'
  }
}
