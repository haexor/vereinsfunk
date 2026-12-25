import net from 'node:net'
import { chromium } from 'playwright'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PlaywrightWebsiteRenderer } from './websiteRenderer.js'

afterEach(() => { vi.restoreAllMocks() })

function canConnect(server: string): Promise<boolean> {
  const { hostname, port } = new URL(server)
  return new Promise((resolve) => {
    const socket = net.connect(Number(port), hostname)
    socket.on('connect', () => { socket.destroy(); resolve(true) })
    socket.on('error', () => resolve(false))
  })
}

describe('PlaywrightWebsiteRenderer', () => {
  it('starts Chromium only behind the outbound proxy and closes it when the start fails', async () => {
    let server = ''
    let reachableAtLaunch = false
    vi.spyOn(chromium, 'launch').mockImplementation(async (options) => {
      server = options?.proxy?.server ?? ''
      reachableAtLaunch = server !== '' && await canConnect(server)
      throw new Error('launch failed')
    })
    // Eine IP-Adresse braucht keine Namensaufloesung, der Test also kein Netz.
    await expect(new PlaywrightWebsiteRenderer().render('https://1.1.1.1/')).rejects.toThrow('launch failed')
    expect(reachableAtLaunch).toBe(true)
    expect(await canConnect(server)).toBe(false)
  })

  it.each([
    ['an internal address', 'https://10.0.0.1/', 'blocked_url', false],
    ['a name that does not resolve', 'https://verein.invalid/', 'website_unreachable', true],
  ])('classifies %s without starting a browser', async (_name, url, errorClass, retryable) => {
    const launch = vi.spyOn(chromium, 'launch')
    await expect(new PlaywrightWebsiteRenderer().render(url)).rejects.toMatchObject({ errorClass, retryable })
    expect(launch).not.toHaveBeenCalled()
  })
})
