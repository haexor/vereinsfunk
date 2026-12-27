import { nextTick, ref, watch } from 'vue'
import type { ZodType } from 'zod'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiRequestError } from '../utils/apiClient'
import { useScopedLoad } from './useLatestRequest'
import type { SessionState } from './useSession'
import { useStartTasks } from './useStartTasks'

const A = '10000000-1000-4000-8000-00000000000a'
const B = '10000000-1000-4000-8000-00000000000b'
const POST = '10000000-1000-4000-8000-0000000000f0'
const club = (organizationId: string, organizationName: string, organizationRoles: string[] = []) =>
  ({ organizationId, organizationName, organizationTimezone: 'Europe/Berlin', organizationRoles, departments: [] })
const stage = (id: string) => ({
  id, position: 1, scope: 'organization', label: 'Verein', mode: 'named', minimumApprovals: 1, isMinorStage: false, status: 'open',
  reviewerUserIds: [], deadlineAt: null, isOverdue: false, post: { id: POST, title: 'Heimsieg', departmentId: null, teamId: null },
})

describe('useStartTasks', () => {
  let failing = ''
  let onboarding: () => unknown = () => ({ completedSteps: [], dismissedAt: null })
  let logo: string | null = null
  const request = vi.fn(async (path: string, options: { query: { organizationId: string } }, schema: ZodType) => {
    if (failing === options.query.organizationId) throw new Error('offline')
    if (path === '/v1/onboarding') return schema.parse(onboarding())
    return schema.parse([stage(options.query.organizationId)])
  })

  beforeEach(() => {
    failing = ''
    logo = null
    onboarding = () => ({ completedSteps: [], dismissedAt: null })
    request.mockClear()
    const table = (data: unknown) => { const query = { select: () => query, eq: () => query, maybeSingle: async () => ({ data, error: null }) }; return query }
    vi.stubGlobal('ref', ref)
    vi.stubGlobal('watch', watch)
    vi.stubGlobal('useScopedLoad', useScopedLoad)
    vi.stubGlobal('useApiClient', () => ({ request }))
    vi.stubGlobal('useSupabaseClient', () => ({
      from: (name: string) => table(name === 'organization_brand_profiles' ? { logo_asset_id: logo } : { responsible_person_profile_id: null }),
    }))
  })
  afterEach(() => vi.unstubAllGlobals())

  const load = async (scopes: unknown[]) => {
    const session = ref({ scopes } as unknown as SessionState)
    const result = useStartTasks(session)
    await result.ready
    return { session, ...result }
  }

  it('collects the approvals of every club of the person', async () => {
    const { tasks, failed } = await load([club(A, 'Nord'), club(B, 'Süd')])
    expect(tasks.value.map((task) => [task.groupName, task.title])).toEqual([['Nord', 'Beitrag freigeben: Heimsieg'], ['Süd', 'Beitrag freigeben: Heimsieg']])
    expect(failed.value).toBe(false)
  })

  it('asks for missing setup steps only where the person manages the club', async () => {
    const { tasks } = await load([club(A, 'Nord', ['organization_owner']), club(B, 'Süd', ['viewer'])])
    expect(tasks.value.filter((task) => task.area === 'Verein').map((task) => [task.groupName, task.to])).toEqual([['Nord', '/marke'], ['Nord', '/einstellungen/impressum']])
    expect(request.mock.calls.filter(([path]) => path === '/v1/onboarding')).toHaveLength(1)
  })

  it('treats a club without onboarding state as not set up, not as a failure', async () => {
    onboarding = () => { throw new ApiRequestError('not_found', 404) }
    logo = POST
    const { tasks, failed } = await load([club(A, 'Nord', ['organization_owner'])])
    expect(tasks.value.map((task) => task.to)).toContain('/einstellungen/impressum')
    expect(failed.value).toBe(false)
  })

  it('keeps the tasks of the other clubs and reports the failure when one cannot be loaded', async () => {
    failing = B
    const { tasks, failed } = await load([club(A, 'Nord'), club(B, 'Süd')])
    expect(tasks.value.map((task) => task.groupName)).toEqual(['Nord'])
    expect(failed.value).toBe(true)
  })

  it('loads again when the clubs of the person change', async () => {
    const { session, tasks } = await load([club(A, 'Nord')])
    session.value = { scopes: [club(B, 'Süd')] } as unknown as SessionState
    await nextTick()
    await vi.waitFor(() => expect(tasks.value.map((task) => task.groupName)).toEqual(['Süd']))
  })
})
