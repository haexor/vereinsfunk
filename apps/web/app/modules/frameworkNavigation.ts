import type { Permission } from '@vereinsfunk/authorization'
import type { AppModule } from '@vereinsfunk/contracts'

// Paket 056: Seiten zum Verwalten des Vereins. Ein Eintrag erscheint nur, wenn die Person auf
// der Seite etwas sehen oder tun kann -- dieselben Rechte, die die Seite selbst prueft. Ausgewertet
// wie die Module (Paket 055) auf den Ebenen, auf denen die Person eine Rolle hat. Komfort, keine
// Sicherheit: API und RLS setzen die Rechte durch, die Seiten zeigen bei Direktaufruf einen Hinweis.

export interface FrameworkNavItem {
  label: string
  to: string
  // Eines dieser Rechte genuegt.
  permissions: readonly Permission[]
  // Seite gehoert fachlich zu einem Modul und erscheint nur, wenn es fuer die Person sichtbar ist.
  module?: AppModule
  // Nur im Arbeitsbereich "Verein" (Vertrag und Datenschutz des ganzen Vereins).
  organizationOnly?: boolean
  // Rechte muessen am aktiven Arbeitsbereich gelten statt nur auf irgendeiner Ebene.
  activeScopeOnly?: boolean
  // Die Seite kennt keine Mannschaftsebene (siehe modules/registry.ts).
  notForTeams?: boolean
}

const STRUCTURE_MANAGE: readonly Permission[] = ['organization.manage', 'department.manage', 'team.manage']

export const frameworkNavigation: readonly FrameworkNavItem[] = [
  { label: 'Marke', to: '/marke', permissions: ['brand.manage'], activeScopeOnly: true, notForTeams: true },
  { label: 'Struktur', to: '/struktur', permissions: STRUCTURE_MANAGE },
  { label: 'Personen', to: '/mitglieder', permissions: ['directory.read', 'member.invite'] },
  // Plan 061: Rollen und Einladungen, bis sie auf die Seite der Person umziehen.
  { label: 'Zugang', to: '/mitglieder/zugang', permissions: ['organization.manage'] },
  { label: 'Verzeichnis', to: '/verzeichnis', permissions: ['directory.read'] },
  { label: 'Einwilligungen', to: '/einwilligungen', permissions: ['consent.manage'] },
  { label: 'Integrationen', to: '/integrationen', permissions: ['integration.manage'] },
  // Module abwaehlen darf, wer die Ebene verwaltet (POLICY_MANAGE_PERMISSION in der API).
  { label: 'Module', to: '/einstellungen/module', permissions: STRUCTURE_MANAGE },
  // Richtlinien fuer Beitraege (Themen, Hashtags, Freigaben) -- fachlich Social Media (Plan 051).
  { label: 'Richtlinien', to: '/einstellungen', permissions: STRUCTURE_MANAGE, module: 'social_media' },
  { label: 'Tarif', to: '/einstellungen/tarif', permissions: ['billing.manage', 'organization.manage'], organizationOnly: true },
  { label: 'Recht & Datenschutz', to: '/einstellungen/recht', permissions: ['organization.manage'], organizationOnly: true },
  { label: 'Betroffenenanfragen', to: '/datenschutz/anfragen', permissions: ['organization.manage'], organizationOnly: true },
]

/** Die Eintraege, die die Person im aktuellen Arbeitsbereich sinnvoll nutzen kann. */
export function visibleFrameworkNavigation(
  items: readonly FrameworkNavItem[],
  context: {
    inDepartment: boolean
    inTeam: boolean
    canUse: (permission: Permission) => boolean
    canUseAtActiveScope: (permission: Permission) => boolean
    isModuleVisible: (module: AppModule) => boolean
  },
): FrameworkNavItem[] {
  return items.filter((item) =>
    (!item.organizationOnly || !context.inDepartment)
    && (!item.notForTeams || !context.inTeam)
    && (!item.module || context.isModuleVisible(item.module))
    && item.permissions.some((permission) =>
      item.activeScopeOnly ? context.canUseAtActiveScope(permission) : context.canUse(permission)))
}
