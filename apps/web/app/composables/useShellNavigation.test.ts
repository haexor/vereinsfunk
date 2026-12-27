import type { AppModule } from '@vereinsfunk/contracts'
import { computed, nextTick, reactive, ref, watch } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { tabsForPath } from '../modules/areas'
import type { ActiveScope } from './useScope'
import { useShellNavigation } from './useShellNavigation'

const ORGANIZATION: ActiveScope = { organizationId: 'verein-1', departmentId: null, teamId: null }
const DEPARTMENT: ActiveScope = { ...ORGANIZATION, departmentId: 'fussball' }
const TEAM: ActiveScope = { ...DEPARTMENT, teamId: 'u13' }

describe('useShellNavigation', () => {
  const navigateTo = vi.fn()

  beforeEach(() => {
    vi.stubGlobal('computed', computed)
    vi.stubGlobal('watch', watch)
    vi.stubGlobal('navigateTo', navigateTo)
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    navigateTo.mockReset()
  })

  // Alle Rechte und Module: unterschieden wird hier nur nach dem Arbeitsbereich.
  function shell(active: ActiveScope, path = '/', locked: AppModule[] = [], query = {}, permissions: { canUse: (permission: string) => boolean; canUseAtActiveScope: (permission: string) => boolean } = { canUse: () => true, canUseAtActiveScope: () => true }) {
    vi.stubGlobal('useRoute', () => reactive({ path, fullPath: path, query }))
    const scope = ref<ActiveScope | null>(active)
    const modules = { enabled: ref(null), locked: ref(locked), isEnabled: (module: AppModule) => !locked.includes(module), ...permissions, ensureLoaded: vi.fn() }
    const navigation = useShellNavigation(scope, modules as unknown as Parameters<typeof useShellNavigation>[1])
    const labels = () => navigation.areas.value.flatMap((area) => area.menu.flatMap((item) => item.pages.map((page) => page.label)))
    return { scope, labels, ...navigation }
  }

  it('hides pages without a team level in a team only', () => {
    const { scope, labels } = shell(DEPARTMENT)
    expect(labels()).toEqual(expect.arrayContaining(['Marke', 'Bildstil', 'Textbausteine', 'Stilprofile', 'Bildkomposition']))
    scope.value = TEAM
    for (const label of ['Bildstil', 'Textbausteine']) expect(labels()).not.toContain(label)
    expect(labels()).toEqual(expect.arrayContaining(['Marke', 'Stilprofile', 'Bildkomposition']))
  })

  it('leads to the posts when someone reviews them only in a group below', () => {
    const only = (granted: string) => shell(ORGANIZATION, '/', [], {}, { canUse: (permission) => permission === granted, canUseAtActiveScope: () => false }).labels()
    expect(only('post.approve')).toContain('Beiträge')
    expect(only('post.create')).not.toContain('Beiträge')
  })

  it('knows the active area, menu entry and tabs of a page', () => {
    const { areas, activeArea, activeItem } = shell(ORGANIZATION, '/struktur')
    expect(activeArea.value?.key).toBe('verein')
    expect(activeItem.value?.label).toBe('Abteilungen')
    expect(tabsForPath(areas.value, '/struktur')).toBeNull()
    expect(tabsForPath(areas.value, '/einstellungen/datenquellen')?.pages.map((tab) => tab.label)).toContain('Datenquellen')
  })

  it.each([
    ['a detail page', '/personen/42'],
    ['the post editor', '/erstellen'],
    ['a menu entry with a single page', '/kalender'],
    ['a page outside every area', '/profil'],
  ])('shows no tabs on %s', (_, path) => {
    expect(tabsForPath(shell(ORGANIZATION, path).areas.value, path)).toBeNull()
  })

  it.each(['/bildstil', '/textbausteine'])('leaves %s when a team becomes the working area', async (path) => {
    const { scope } = shell(DEPARTMENT, path)
    expect(navigateTo).not.toHaveBeenCalled()
    scope.value = TEAM
    await nextTick()
    expect(navigateTo).toHaveBeenCalledWith('/')
  })

  it('keeps pages with a team level open, and leaves organization pages in a department', () => {
    shell(TEAM, '/erstellen')
    shell(ORGANIZATION, '/einstellungen/tarif')
    expect(navigateTo).not.toHaveBeenCalled()
    shell(DEPARTMENT, '/einstellungen/tarif')
    expect(navigateTo).toHaveBeenCalledWith('/')
  })

  it('shows a locked module as an entry that leads to the offer', () => {
    const { areas, activeArea } = shell(ORGANIZATION, '/modul-inaktiv', ['playerboard'], { modul: 'playerboard' })
    expect(areas.value.at(-1)).toMatchObject({ key: 'playerboard', locked: true, to: '/modul-inaktiv?modul=playerboard', menu: [] })
    expect(activeArea.value?.key).toBe('playerboard')
    expect(areas.value.filter((area) => area.locked)).toHaveLength(1)
  })

  it('shows no lock and no active area without locked modules', () => {
    const { areas, activeArea } = shell(ORGANIZATION, '/modul-inaktiv', [], { modul: 'unbekannt' })
    expect(areas.value.some((area) => area.locked)).toBe(false)
    expect(activeArea.value).toBeNull()
  })
})
