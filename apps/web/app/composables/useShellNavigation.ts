import type { Ref } from 'vue'
import { lockedArea, menuForPath, visibleAreas, type ShellPage } from '../modules/areas'
import { frameworkNavigation, visibleFrameworkNavigation } from '../modules/frameworkNavigation'
import { appModuleOrder, appModuleRegistry, moduleForPath, type ModuleNavItem } from '../modules/registry'
import type { ActiveScope } from './useScope'

type ScopeModules = Awaited<ReturnType<typeof useScopeModules>>

// Paket 051, PR 3: die Shell besteht aus Rahmen-Seiten (immer sichtbar) und den Seiten der im
// Arbeitsbereich wirksamen Module; modules/areas.ts gliedert sie in Bereiche. Solange die
// Modulauswahl unbekannt ist (enabled = null: laedt noch oder Ladefehler), zeigt sie alle Module --
// die API setzt die Auswahl ohnehin selbst durch.
const corePages: readonly ShellPage[] = [
  { label: 'Start', to: '/' },
  { label: 'Kalender', to: '/kalender' },
]
const organizationOnlyRoutes = new Set(frameworkNavigation.filter((item) => item.organizationOnly).map((item) => item.to))
const notForTeamsRoutes = new Set(
  [...frameworkNavigation, ...appModuleOrder.flatMap((module) => appModuleRegistry[module].managementNavigation)]
    .filter((item) => item.notForTeams).map((item) => item.to),
)

export function useShellNavigation(scope: Ref<ActiveScope | null>, modules: ScopeModules) {
  const route = useRoute()
  const {
    enabled: enabledModules,
    locked: lockedModules,
    isEnabled: isModuleEnabled,
    canUse,
    canUseAtActiveScope,
    ensureLoaded,
  } = modules

  // Eine Seite erscheint nur mit einem der fuer sie noetigen Rechte (Paket 056); Menuepunkte und
  // Bereiche ohne sichtbare Seite entfallen ganz.
  const navItemVisible = (item: ModuleNavItem) => !(item.notForTeams && scope.value?.teamId) && (item.permissions.some((permission) =>
    item.activeScopeOnly ? canUseAtActiveScope(permission) : canUse(permission)) || Boolean(item.anyScopePermissions?.some(canUse)))
  const areas = computed(() => [...visibleAreas([
    ...corePages,
    ...visibleFrameworkNavigation(frameworkNavigation, {
      inDepartment: Boolean(scope.value?.departmentId),
      inTeam: Boolean(scope.value?.teamId),
      canUse,
      canUseAtActiveScope,
      isModuleVisible: isModuleEnabled,
    }),
    ...appModuleOrder.filter((module) => isModuleEnabled(module)).flatMap((module) =>
      [...appModuleRegistry[module].navigation, ...appModuleRegistry[module].managementNavigation].filter(navItemVisible)),
  ]), ...lockedModules.value.map(lockedArea)])
  const location = computed(() => menuForPath(route.path))
  const activeArea = computed(() => areas.value.find((area) =>
    route.path === '/modul-inaktiv' ? area.locked && area.key === route.query.modul : area.key === location.value?.area) ?? null)
  const activeItem = computed(() => activeArea.value?.menu.find((item) => item.label === location.value?.item) ?? null)
  // Reiter stehen auf den Unterseiten selbst, nicht auf Detailseiten: die haben ihren eigenen Rueckweg.
  const tabs = computed(() => {
    const pages = activeItem.value?.pages ?? []
    return pages.length > 1 && pages.some((page) => page.to === route.path) ? pages : []
  })

  // Wechsel des Vereins laedt dessen Modulauswahl neu. Wird ein Bereich gewaehlt, in dem das Modul
  // der offenen Seite aus ist, fuehrt das auf die Erklaerseite -- wie ein Direktaufruf
  // (middleware/module.global.ts); umgekehrt fuehrt die Erklaerseite selbst zurueck, sobald es wirkt.
  watch(
    () => scope.value?.organizationId,
    (organizationId, previous) => {
      if (organizationId && previous && organizationId !== previous) void ensureLoaded()
    },
  )
  watch(
    () => [enabledModules.value, route.path] as const,
    ([, path]) => {
      const module = moduleForPath(path)
      if (module && !isModuleEnabled(module))
        void navigateTo({ path: '/modul-inaktiv', query: { modul: module, von: route.fullPath } })
    },
  )

  // Vereinsweite Vertrags- und Datenschutzthemen dürfen nicht im Arbeitsbereich einer
  // Abteilung offen bleiben, auch nicht über einen alten Tab oder einen Direktlink. Dasselbe gilt für
  // Seiten ohne Mannschaftsebene: Sie würden dort unbemerkt die Abteilung bearbeiten.
  watch(
    () => [scope.value?.departmentId, scope.value?.teamId, route.path] as const,
    ([departmentId, teamId, path]) => {
      if ((departmentId && organizationOnlyRoutes.has(path)) || (teamId && notForTeamsRoutes.has(path))) void navigateTo('/')
    },
    { immediate: true },
  )

  return { areas, activeArea, activeItem, tabs }
}
