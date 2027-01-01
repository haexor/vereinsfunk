import { ref, type Ref } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { checkAppVersion, useAppStart, waitForSession } from './useAppStart'

const native = vi.hoisted(() => ({ nativeAppVersion: vi.fn() }))
vi.mock('../utils/nativeApp', () => native)

describe('useAppStart', () => {
  const resume = vi.fn(async () => undefined)
  beforeEach(() => {
    resume.mockClear()
    vi.useFakeTimers()
    const states = new Map<string, Ref<unknown>>()
    vi.stubGlobal('useState', (key: string, init: () => unknown) => {
      if (!states.has(key)) states.set(key, ref(init()))
      return states.get(key)
    })
    vi.stubGlobal('useRuntimeConfig', () => ({ public: { apiBase: 'https://api.example' } }))
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('starts when the session is back and stops without a connection', async () => {
    await waitForSession(Promise.resolve('ready'), resume)
    expect(useAppStart().problem.value).toBeNull()
    await waitForSession(Promise.resolve('offline'), resume)
    expect(useAppStart().problem.value).toBe('offline')
  })

  it('does not wait forever, and continues by itself when the session comes late', async () => {
    let finish: (result: 'ready' | 'offline') => void = () => undefined
    const waiting = waitForSession(new Promise((resolve) => { finish = resolve }), resume)
    await vi.advanceTimersByTimeAsync(8000)
    await waiting
    expect(useAppStart().problem.value).toBe('offline')
    expect(resume).not.toHaveBeenCalled()
    finish('ready')
    await vi.advanceTimersByTimeAsync(0)
    expect(resume).toHaveBeenCalledOnce()
  })

  it.each([
    ['1.0.0', '1.0.0', null],
    ['1.10.0', '1.9.3', null],
    ['1.9.3', '1.10.0', 'outdated'],
    ['1.0.0', '2.0.0', 'outdated'],
  ])('compares version %s with the minimum %s', async (version, minimumVersion, problem) => {
    native.nativeAppVersion.mockResolvedValue(version)
    vi.stubGlobal('$fetch', async () => ({ minimumVersion }))
    await checkAppVersion()
    expect(useAppStart().problem.value).toBe(problem)
  })

  it.each([
    ['the API does not answer', async () => { throw new Error('offline') }],
    ['the answer is malformed', async () => ({ minimumVersion: 'neu' })],
  ])('starts normally when %s', async (_name, fetch) => {
    vi.stubGlobal('$fetch', fetch)
    await checkAppVersion()
    expect(useAppStart().problem.value).toBeNull()
  })

  it('keeps the notice about an old version when the session is slow', async () => {
    useAppStart().problem.value = 'outdated'
    await waitForSession(Promise.resolve('offline'), resume)
    expect(useAppStart().problem.value).toBe('outdated')
  })
})
