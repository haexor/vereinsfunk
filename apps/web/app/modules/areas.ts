import { House, Shield } from '@lucide/vue'
import type { AppModule } from '@vereinsfunk/contracts'
import type { Component, ComputedRef, InjectionKey } from 'vue'
import { appModuleRegistry } from './registry'

// Plan 059: gliedert die Seiten in Bereiche (Hauptleiste), Menuepunkte und Reiter. Rechte und Module
// prueft weiterhin useShellNavigation(); hier kommen nur Seiten an, die die Person sehen darf.

export interface ShellPage {
  label: string
  to: string
}

export type AreaKey = 'start' | 'verein' | AppModule

interface AreaMenuDefinition {
  label: string
  // In der Reihenfolge der Reiter; der Menuepunkt fuehrt auf die erste erlaubte Seite.
  pages: readonly string[]
  // Seiten ohne eigenen Reiter, die zu diesem Menuepunkt gehoeren.
  detailRoutes?: readonly string[]
}

interface AreaDefinition {
  key: AreaKey
  label: string
  icon: Component
  menu: readonly AreaMenuDefinition[]
}

export interface ShellArea {
  key: string
  label: string
  icon: Component
  to: string
  menu: { label: string; to: string; pages: ShellPage[] }[]
  // Modul ausserhalb des Tarifs: Der Eintrag fuehrt zum Angebot.
  locked?: boolean
}

/** Eintrag der Hauptleiste fuer ein nicht gebuchtes Modul. */
export function lockedArea(module: AppModule): ShellArea {
  const { label, icon } = appModuleRegistry[module]
  return { key: module, label, icon, to: `/modul-inaktiv?modul=${module}`, menu: [], locked: true }
}

function moduleArea(module: AppModule, menu: readonly AreaMenuDefinition[]): AreaDefinition {
  const { label, icon } = appModuleRegistry[module]
  return { key: module, label, icon, menu }
}

export const areaDefinitions: readonly AreaDefinition[] = [
  { key: 'start', label: 'Start', icon: House, menu: [{ label: 'Start', pages: ['/'] }] },
  {
    key: 'verein',
    label: 'Verein',
    icon: Shield,
    menu: [
      { label: 'Kalender', pages: ['/kalender'] },
      { label: 'Mitglieder', pages: ['/mitglieder', '/mitglieder/rechte'], detailRoutes: ['/personen'] },
      { label: 'Abteilungen', pages: ['/struktur'] },
      { label: 'Marke', pages: ['/marke'] },
      {
        label: 'Einstellungen',
        pages: ['/einstellungen/tarif', '/einstellungen/datenquellen', '/einstellungen/impressum', '/einstellungen/datenschutz'],
      },
    ],
  },
  moduleArea('social_media', [
    { label: 'Beiträge', pages: ['/beitraege'], detailRoutes: ['/erstellen'] },
    { label: 'Assistent', pages: ['/assistent'] },
    { label: 'Auswertung', pages: ['/auswertung'] },
    {
      label: 'Einstellungen',
      pages: ['/kanaele', '/bildstil', '/bildkomposition', '/stilprofile', '/textbausteine', '/einstellungen'],
    },
  ]),
  moduleArea('playerboard', [
    { label: 'Rangliste', pages: ['/playerboard'] },
    { label: 'Trainings', pages: ['/playerboard/trainings'] },
    { label: 'Spiele', pages: ['/playerboard/spiele', '/playerboard/analytics'] },
    { label: 'Kader', pages: ['/playerboard/kader'] },
    {
      label: 'Einstellungen',
      pages: ['/playerboard/einstellungen', '/playerboard/kategorien', '/playerboard/veo'],
    },
  ]),
  moduleArea('matchspace', [{ label: 'Spiele', pages: ['/matchspace/spiele'] }]),
  moduleArea('card_creator', [{ label: 'Karten', pages: ['/card-creator'] }]),
]

const menuRoutes = areaDefinitions
  .flatMap((area) =>
    area.menu.flatMap((item) =>
      [...item.pages, ...(item.detailRoutes ?? [])].map((route) => ({ route, area: area.key, item: item.label })),
    ),
  )
  .sort((a, b) => b.route.length - a.route.length)

/** Bereich und Menuepunkt eines Pfads. Der genaueste Treffer gilt: /einstellungen/tarif vor /einstellungen. */
export function menuForPath(path: string): { area: AreaKey; item: string } | null {
  const match = menuRoutes.find(({ route }) => path === route || path.startsWith(`${route}/`))
  return match ? { area: match.area, item: match.item } : null
}

// AppShell stellt die Bereiche bereit, PageHeader leitet daraus die Reiter ab.
export const shellAreasKey: InjectionKey<ComputedRef<readonly ShellArea[]>> = Symbol('shell-areas')

/**
 * Reiter einer Seite samt Name ihres Menuepunkts. Sie stehen auf den Unterseiten selbst, nicht auf
 * Detailseiten: die haben ihren eigenen Rueckweg.
 */
export function tabsForPath(areas: readonly ShellArea[], path: string): { label: string; pages: ShellPage[] } | null {
  const item = areas.flatMap((area) => area.menu).find(({ pages }) => pages.length > 1 && pages.some((page) => page.to === path))
  return item ? { label: item.label, pages: item.pages } : null
}

/** Bereiche und Menuepunkte mit mindestens einer erlaubten Seite. */
export function visibleAreas(allowedPages: readonly ShellPage[]): ShellArea[] {
  const allowed = new Map(allowedPages.map((page) => [page.to, page]))
  return areaDefinitions.flatMap(({ key, label, icon, menu: definitions }) => {
    const menu = definitions.flatMap((item) => {
      const pages = item.pages.flatMap((to) => {
        const page = allowed.get(to)
        return page ? [{ label: page.label, to }] : []
      })
      return pages[0] ? [{ label: item.label, to: pages[0].to, pages }] : []
    })
    return menu[0] ? [{ key, label, icon, to: menu[0].to, menu }] : []
  })
}
