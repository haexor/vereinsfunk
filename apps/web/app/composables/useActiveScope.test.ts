import { computed, ref } from 'vue'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useActiveScope } from './useActiveScope'

const MEMBERSHIP = {
  organizationId: 'verein-1',
  organizationName: 'SV Musterstadt',
  organizationTimezone: 'Europe/Vienna',
  organizationRoles: [],
  departments: [],
}

describe('useActiveScope', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('exposes the active organization and its timezone, falling back for an unknown one', async () => {
    const scope = ref({ organizationId: 'verein-1', departmentId: null as string | null, teamId: null as string | null })
    vi.stubGlobal('computed', computed)
    vi.stubGlobal('useSession', async () => ref({ scopes: [MEMBERSHIP] }))
    vi.stubGlobal('useScope', async () => scope)

    const active = await useActiveScope()
    expect(active.organization.value?.organizationName).toBe('SV Musterstadt')
    expect(active.organizationTimezone.value).toBe('Europe/Vienna')

    scope.value = { organizationId: 'verein-2', departmentId: null, teamId: null }
    expect(active.organization.value).toBeNull()
    expect(active.organizationTimezone.value).toBe('Europe/Berlin')
  })

  it('names the level of the working area', async () => {
    const scope = ref({ organizationId: 'verein-1', departmentId: null as string | null, teamId: null as string | null })
    vi.stubGlobal('computed', computed)
    vi.stubGlobal('useSession', async () => ref({ scopes: [MEMBERSHIP] }))
    vi.stubGlobal('useScope', async () => scope)

    const { level, departmentId, teamId } = await useActiveScope()
    expect([level.value, teamId.value]).toEqual(['organization', null])
    scope.value = { ...scope.value, departmentId: 'fussball' }
    expect([level.value, teamId.value]).toEqual(['department', null])
    scope.value = { ...scope.value, teamId: 'u13' }
    expect([level.value, departmentId.value, teamId.value]).toEqual(['team', 'fussball', 'u13'])
  })
})
