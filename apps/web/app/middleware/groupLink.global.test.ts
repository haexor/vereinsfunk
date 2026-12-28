import { computed, ref } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { withScope } from '../composables/useScope'

const CLUB = { organizationId: 'nord', organizationRoles: [], departments: [{ id: 'fussball', roles: [], teams: [{ id: 'u13', roles: ['team_manager'] }] }] }
const U13 = { organizationId: 'nord', departmentId: 'fussball', teamId: 'u13' }
const START = { organizationId: 'sued', departmentId: null, teamId: null }

describe('links that carry their group', () => {
  const navigateTo = vi.fn((target: unknown) => target)
  const scope = ref<unknown>(START)

  beforeEach(() => {
    scope.value = START
    navigateTo.mockClear()
    vi.stubGlobal('computed', computed)
    vi.stubGlobal('defineNuxtRouteMiddleware', (middleware: unknown) => middleware)
    vi.stubGlobal('navigateTo', navigateTo)
    vi.stubGlobal('useSession', async () => ref({ scopes: [CLUB] }))
    vi.stubGlobal('useScope', async () => scope)
  })
  afterEach(() => vi.unstubAllGlobals())

  const open = async (link: string) => {
    const { default: middleware } = await import('./groupLink.global')
    const url = new URL(link, 'http://localhost')
    await middleware({ path: url.pathname, query: Object.fromEntries(url.searchParams), hash: '' } as never, {} as never)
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
})
