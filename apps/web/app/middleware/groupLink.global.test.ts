import { computed, ref } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { withScope } from '../composables/useScope'

const CLUB = { organizationId: 'nord', organizationRoles: [], departments: [{ id: 'fussball', roles: [], teams: [{ id: 'u13', roles: ['team_manager'] }] }] }
const U13 = { organizationId: 'nord', departmentId: 'fussball', teamId: 'u13' }
const START = { organizationId: 'sued', departmentId: null, teamId: null }

describe('links that carry their group', () => {
  const navigateTo = vi.fn((target: unknown) => target)
  const scope = ref<unknown>(START)
  const nuxtApp = { isHydrating: false }

  beforeEach(() => {
    scope.value = START
    navigateTo.mockClear()
    nuxtApp.isHydrating = false
    vi.stubGlobal('useNuxtApp', () => nuxtApp)
    vi.stubGlobal('computed', computed)
    vi.stubGlobal('defineNuxtRouteMiddleware', (middleware: unknown) => middleware)
    vi.stubGlobal('navigateTo', navigateTo)
    vi.stubGlobal('useSession', async () => ref({ scopes: [CLUB] }))
    vi.stubGlobal('useScope', async () => scope)
  })
  afterEach(() => vi.unstubAllGlobals())

  const route = (link: string) => {
    const url = new URL(link, 'http://localhost')
    return { path: url.pathname, query: Object.fromEntries(url.searchParams), hash: '' }
  }
  const open = async (link: string, from = '/') => {
    const { default: middleware } = await import('./groupLink.global')
    await middleware(route(link) as never, route(from) as never)
  }

  it('switches to the group and drops it from the address', async () => {
    await open(withScope('/erstellen?fixtureId=1', U13))
    expect(scope.value).toEqual(U13)
    expect(navigateTo).toHaveBeenCalledWith({ path: '/erstellen', query: { fixtureId: '1' }, hash: '' })
  })

  it.each([
    ['another club', { ...U13, organizationId: 'fremd' }],
    ['an unknown team', { ...U13, teamId: 'u99' }],
  ])('keeps the selection for %s', async (_label, target) => {
    await open(withScope('/freigaben', target))
    expect(scope.value).toEqual(START)
    expect(navigateTo).toHaveBeenCalledWith({ path: '/freigaben', query: {}, hash: '' })
  })

  it('leaves other addresses alone', async () => {
    await open('/freigaben?team=u13')
    expect(navigateTo).not.toHaveBeenCalled()
  })

  it('selects the team of a matchspace link, also in another club, and keeps the address', async () => {
    await open('/matchspace/spiele/g1?team=u13')
    expect(scope.value).toEqual(U13)
    expect(navigateTo).not.toHaveBeenCalled()
  })

  it('selects the team again when the page is opened directly', async () => {
    nuxtApp.isHydrating = true
    await open('/matchspace/spiele/g1?team=u13', '/matchspace/spiele/g1?team=u13')
    expect(scope.value).toEqual(U13)
  })

  it('keeps the switcher above when only the scene changes', async () => {
    await open('/matchspace/spiele/g1?team=u13&szene=s2', '/matchspace/spiele/g1?team=u13')
    expect(scope.value).toEqual(START)
  })
})
