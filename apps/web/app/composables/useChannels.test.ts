import { computed, effectScope, nextTick, reactive, ref, watch } from 'vue'
import type { ZodType } from 'zod'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useScopedLoad } from './useLatestRequest'
import { useChannels } from './useChannels'

const PENDING_ID = '10000000-1000-4000-8000-000000000001'

describe('useChannels', () => {
  // Je Test ein eigener Ref: Watcher frueherer Tests duerfen auf Wechsel hier nicht reagieren.
  let scope = ref({ organizationId: 'A', departmentId: null as string | null })
  const route = { query: {} as Record<string, string> }
  let gateB: Promise<void> = Promise.resolve()
  let openB = () => {}
  let authorizationUrl = 'https://www.facebook.com/dialog/oauth'
  const request = vi.fn(async (path: string, _options?: unknown, schema?: ZodType) => {
    if (path.startsWith('/v1/channels/connect/')) return schema!.parse({ authorizationUrl })
    const organizationId = /^\/v1\/organizations\/([^/]+)\//.exec(path)?.[1]
    if (organizationId === 'B') await gateB
    if (path.endsWith('/channels')) return [{ id: `${organizationId}-channel`, scopes: [] }]
    if (path.endsWith('/members')) return []
    return {}
  })

  const states = new Map<string, unknown>()
  beforeEach(() => {
    states.clear()
    vi.stubGlobal('useState', (key: string, init: () => unknown) => states.get(key) ?? states.set(key, ref(init())).get(key))
    scope = ref({ organizationId: 'A', departmentId: null })
    route.query = {}
    authorizationUrl = 'https://www.facebook.com/dialog/oauth'
    gateB = new Promise<void>((resolve) => { openB = resolve })
    request.mockClear()
    const departments = { select: () => departments, eq: () => departments, is: () => departments, order: async () => ({ data: [], error: null }) }
    vi.stubGlobal('ref', ref)
    vi.stubGlobal('computed', computed)
    vi.stubGlobal('reactive', reactive)
    vi.stubGlobal('watch', watch)
    vi.stubGlobal('useScopedLoad', useScopedLoad)
    vi.stubGlobal('useApiClient', () => ({ request }))
    vi.stubGlobal('useRoute', () => route)
    vi.stubGlobal('useScope', async () => scope)
    vi.stubGlobal('useSupabaseClient', () => ({ from: () => departments }))
    vi.stubGlobal('useCan', () => true)
    vi.stubGlobal('window', { location: { href: 'https://app.example/kanaele' } })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('keeps the newest club when a slower answer for a previous club arrives late', async () => {
    const channels = await useChannels()

    scope.value = { organizationId: 'B', departmentId: null }
    await nextTick()
    scope.value = { organizationId: 'C', departmentId: null }
    await nextTick()
    await vi.waitFor(() => expect(channels.loading.value).toBe(false))
    openB()
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(channels.channels.value.map((channel) => channel.id)).toEqual(['C-channel'])
    expect(channels.loading.value).toBe(false)
  })

  it('drops the chosen owner department when the club changes', async () => {
    const channels = await useChannels()
    channels.connectDepartmentId.value = 'department-of-A'

    scope.value = { organizationId: 'C', departmentId: null }
    await nextTick()

    expect(channels.connectDepartmentId.value).toBe('')
  })

  it('stops reloading after the owning page is gone', async () => {
    const page = effectScope()
    await page.run(() => useChannels())
    request.mockClear()
    page.stop()

    scope.value = { organizationId: 'C', departmentId: null }
    await nextTick()

    expect(request).not.toHaveBeenCalled()
  })

  it('ignores a pending connection id that is not a UUID instead of putting it into the API path', async () => {
    route.query = { pending: '../channels/x/verify' }

    const channels = await useChannels()

    expect(channels.pendingId.value).toBeNull()
    expect(request.mock.calls.some(([path]) => path.includes('oauth-pending'))).toBe(false)
  })

  it('loads a pending connection by its UUID', async () => {
    route.query = { pending: PENDING_ID }

    await useChannels()

    expect(request).toHaveBeenCalledWith(`/v1/oauth-pending/${PENDING_ID}`, {}, expect.anything())
  })

  it('refuses to navigate to an authorization URL that is not https', async () => {
    authorizationUrl = 'javascript:alert(document.cookie)'
    const channels = await useChannels()

    await channels.connect('facebook', 'organization', null)

    expect(window.location.href).toBe('https://app.example/kanaele')
    expect(channels.actionError.value).toBe('Die Verbindung konnte nicht gestartet werden.')
  })

  describe('in the app', () => {
    const invoke = vi.fn<(command: string, payload?: unknown) => Promise<void>>(async () => undefined)
    beforeEach(() => {
      invoke.mockClear()
      vi.stubGlobal('isTauri', true)
      vi.stubGlobal('window', { location: { href: 'tauri://localhost/kanaele' }, __TAURI_INTERNALS__: { invoke } })
      vi.stubGlobal('navigateTo', vi.fn(async ({ query }: { query: Record<string, string> }) => { route.query = query }))
    })

    it('asks for the consent in the browser of the device and waits for the code', async () => {
      const channels = await useChannels()
      await channels.connect('facebook', 'organization', null)

      expect(request).toHaveBeenCalledWith('/v1/channels/connect/facebook/start', { query: expect.objectContaining({ client: 'app' }) }, expect.anything())
      expect(invoke).toHaveBeenCalledWith('plugin:opener|open_url', expect.objectContaining({ url: authorizationUrl }), undefined)
      expect(window.location.href).toBe('tauri://localhost/kanaele')
      expect(channels.isAwaitingCode.value).toBe(true)
    })

    it('opens the choice of accounts with the code', async () => {
      const channels = await useChannels()
      request.mockResolvedValueOnce({ id: PENDING_ID })
      channels.isAwaitingCode.value = true
      channels.returnCode.value = '123 456'
      await channels.claimConnection()

      expect(request).toHaveBeenCalledWith('/v1/oauth-pending/claim', { method: 'POST', body: { organizationId: 'A', code: '123456' } }, expect.anything())
      expect(navigateTo).toHaveBeenCalledWith({ path: '/kanaele', query: { pending: PENDING_ID } })
      expect(channels.isAwaitingCode.value).toBe(false)
    })

    it('still asks for the code after someone looked at another page', async () => {
      const first = await useChannels()
      await first.connect('facebook', 'organization', null)
      expect((await useChannels()).isAwaitingCode.value).toBe(true)
    })

    it('lets the server decide whether a code has expired', async () => {
      const first = await useChannels()
      await first.connect('facebook', 'organization', null)
      vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 10 * 60_000 + 1)
      expect((await useChannels()).isAwaitingCode.value).toBe(true)
      vi.mocked(Date.now).mockRestore()
    })

    it('does not open a channel consent flow after switching clubs during the request', async () => {
      let finishRequest!: () => void
      const channels = await useChannels()
      request.mockImplementationOnce(async (_path, _options, schema) => {
        await new Promise<void>((resolve) => { finishRequest = resolve })
        return schema!.parse({ authorizationUrl })
      })
      const connecting = channels.connect('facebook', 'organization', null)
      scope.value = { organizationId: 'B', departmentId: null }
      await nextTick()
      finishRequest()
      await connecting

      expect(invoke).not.toHaveBeenCalled()
      expect(channels.isAwaitingCode.value).toBe(false)
    })

    it('ignores a claim response after switching clubs', async () => {
      let finishClaim!: () => void
      const channels = await useChannels()
      request.mockImplementationOnce(async () => {
        await new Promise<void>((resolve) => { finishClaim = resolve })
        return { id: PENDING_ID }
      })
      channels.isAwaitingCode.value = true
      channels.returnCode.value = '123456'
      const claim = channels.claimConnection()
      scope.value = { organizationId: 'B', departmentId: null }
      await nextTick()
      finishClaim()
      await claim

      expect(navigateTo).not.toHaveBeenCalled()
      expect(channels.isAwaitingCode.value).toBe(false)
    })

    it('keeps the form after a wrong code', async () => {
      const channels = await useChannels()
      request.mockRejectedValueOnce(new Error('not found'))
      channels.isAwaitingCode.value = true
      channels.returnCode.value = '000000'
      await channels.claimConnection()

      expect(channels.actionError.value).toContain('falsch oder abgelaufen')
      expect(channels.isAwaitingCode.value).toBe(true)
    })
  })
})
