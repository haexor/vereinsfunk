import { computed, nextTick, reactive, ref, watch } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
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
  function shell(active: ActiveScope, path = '/') {
    vi.stubGlobal('useRoute', () => reactive({ path, fullPath: path }))
    const scope = ref<ActiveScope | null>(active)
    const modules = { enabled: ref(null), isEnabled: () => true, canUse: () => true, canUseAtActiveScope: () => true, ensureLoaded: vi.fn() }
    const navigation = useShellNavigation(scope, modules as unknown as Parameters<typeof useShellNavigation>[1])
    const labels = () => [
      ...navigation.organizationNavigation.value.map((item) => item.label),
      ...navigation.moduleManagementGroups.value.flatMap((group) => group.managementNavigation.map((item) => item.label)),
    ]
    return { scope, labels }
  }

  it('hides pages without a team level in a team only', () => {
    const { scope, labels } = shell(DEPARTMENT)
    expect(labels()).toEqual(expect.arrayContaining(['Marke', 'Bildstil', 'Textbausteine', 'Stilprofile', 'Bildkomposition']))
    scope.value = TEAM
    for (const label of ['Marke', 'Bildstil', 'Textbausteine']) expect(labels()).not.toContain(label)
    expect(labels()).toEqual(expect.arrayContaining(['Stilprofile', 'Bildkomposition']))
  })

  it.each(['/marke', '/bildstil', '/textbausteine'])('leaves %s when a team becomes the working area', async (path) => {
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
})
