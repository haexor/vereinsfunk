import http from 'node:http'
import net, { type AddressInfo } from 'node:net'
import dgram from 'node:dgram'
import { chromium, type Browser } from 'playwright'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { newGuardedContext } from './browserGuard.js'
import { proxiedLaunchOptions, startOutboundProxy, type OutboundProxy, type OutboundProxyOptions } from './outboundProxy.js'

const PUBLIC_ADDRESS = '203.0.113.10'
const publicLookup = async () => [PUBLIC_ADDRESS]

const cleanups: (() => Promise<unknown>)[] = []
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup()
}, 30_000)

async function startProxy(options: OutboundProxyOptions = {}): Promise<OutboundProxy> {
  const proxy = await startOutboundProxy({ lookupImpl: publicLookup, ...options })
  cleanups.push(() => proxy.close())
  return proxy
}

/** Steht fuer einen Dienst im internen Netz, den die Seite nie erreichen darf. */
async function startInternalServer() {
  const hits: string[] = []
  const server = http.createServer((request, response) => {
    hits.push(request.url ?? '')
    response.setHeader('content-type', 'text/html')
    response.end('<p>intern</p>')
  })
  await new Promise<void>((resolve) => { server.listen(0, '127.0.0.1', resolve) })
  cleanups.push(() => new Promise((resolve) => { server.close(resolve); server.closeAllConnections() }))
  return { hits, origin: `http://127.0.0.1:${(server.address() as AddressInfo).port}` }
}

/** Schickt rohe Bytes an den Proxy und liefert alles, was bis zum Verbindungsende zurueckkommt. */
function sendRaw(proxy: OutboundProxy, payload: string): Promise<string> {
  return new Promise((resolve) => {
    const socket = net.connect(Number(new URL(proxy.server).port), '127.0.0.1', () => socket.write(payload))
    let received = ''
    socket.on('data', (chunk) => { received += chunk.toString() })
    socket.on('close', () => resolve(received))
    socket.on('error', () => {})
  })
}
const connectRequest = (authority: string) => `CONNECT ${authority} HTTP/1.1\r\nHost: ${authority}\r\nConnection: close\r\n\r\n`

describe('startOutboundProxy', () => {
  it.each([
    ['eine http-Anfrage an einen anderen Port', 'http://verein.example.org:8080/', 'Connection: keep-alive'],
    ['eine Anfrage an den Proxy selbst', '/', 'Connection: keep-alive'],
    ['ein Upgrade', 'http://verein.example.org/', 'Connection: Upgrade\r\nUpgrade: websocket'],
  ])('drops %s without an answer', async (_name, target, headers) => {
    const connectImpl = vi.fn((options: net.TcpNetConnectOpts) => net.connect(options))
    const proxy = await startProxy({ connectImpl })
    expect(await sendRaw(proxy, `GET ${target} HTTP/1.1\r\nHost: verein.example.org\r\n${headers}\r\n\r\n`)).toBe('')
    expect(connectImpl).not.toHaveBeenCalled()
  })

  it('sends plain http to the same address on https without connecting', async () => {
    const connectImpl = vi.fn((options: net.TcpNetConnectOpts) => net.connect(options))
    const proxy = await startProxy({ connectImpl })
    const answer = await sendRaw(proxy, 'GET http://www.verein.example.org/start?a=1 HTTP/1.1\r\nHost: www.verein.example.org\r\n\r\n')
    expect(answer).toMatch(/^HTTP\/1\.1 307 [^]*location: https:\/\/www\.verein\.example\.org\/start\?a=1\r\n/i)
    expect(connectImpl).not.toHaveBeenCalled()
  })

  it.each([
    ['einen anderen Port als 443', connectRequest('verein.example.org:5432')],
    ['Port 80', connectRequest('verein.example.org:80')],
    ['eine interne IPv4-Adresse', connectRequest('127.0.0.1:443')],
    ['den Metadatendienst', connectRequest('169.254.169.254:443')],
    ['eine interne IPv6-Adresse', connectRequest('[::1]:443')],
    ['eine IPv4-Adresse in IPv6-Schreibweise', connectRequest('[::ffff:127.0.0.1]:443')],
    ['einen internen Namen', connectRequest('dienst.internal:443')],
    ['ein unlesbares Ziel', connectRequest('verein.example.org:keinport')],
  ])('refuses %s without opening a connection', async (_name, payload) => {
    const connectImpl = vi.fn((options: net.TcpNetConnectOpts) => net.connect(options))
    const answer = await sendRaw(await startProxy({ connectImpl }), payload)
    expect(answer).toMatch(/^HTTP\/1\.1 403 /)
    expect(connectImpl).not.toHaveBeenCalled()
  })

  it('refuses a host as soon as one of its addresses is internal', async () => {
    const connectImpl = vi.fn((options: net.TcpNetConnectOpts) => net.connect(options))
    const proxy = await startProxy({ lookupImpl: async () => [PUBLIC_ADDRESS, '10.0.0.5'], connectImpl })
    expect(await sendRaw(proxy, connectRequest('verein.example.org:443'))).toMatch(/^HTTP\/1\.1 403 /)
    expect(connectImpl).not.toHaveBeenCalled()
  })

  it('answers 502 when the host cannot be resolved', async () => {
    const proxy = await startProxy({ lookupImpl: async () => { throw new Error('EAI_AGAIN') } })
    expect(await sendRaw(proxy, connectRequest('verein.example.org:443'))).toMatch(/^HTTP\/1\.1 502 /)
  })

  it('tunnels to exactly the checked address and never resolves the name a second time', async () => {
    const echo = net.createServer((socket) => { socket.on('error', () => {}); socket.on('data', (chunk) => socket.end(`echo:${chunk.toString()}`)) })
    await new Promise<void>((resolve) => { echo.listen(0, '127.0.0.1', resolve) })
    cleanups.push(() => new Promise((resolve) => { echo.close(resolve) }))
    const lookupImpl = vi.fn(async () => [PUBLIC_ADDRESS, '2001:db8:1::1'])
    const targets: { port: number; addresses: unknown }[] = []
    const proxy = await startProxy({
      lookupImpl,
      connectImpl: (options) => {
        options.lookup!('verein.example.org', { all: true }, (_error, addresses) => { targets.push({ port: options.port, addresses }) })
        return net.connect((echo.address() as AddressInfo).port, '127.0.0.1')
      },
    })
    // Nutzdaten im selben Paket wie CONNECT duerfen nicht verloren gehen.
    expect(await sendRaw(proxy, `${connectRequest('verein.example.org:443')}hallo`)).toMatch(/^HTTP\/1\.1 200 [^]*echo:hallo$/)
    expect(targets).toEqual([{ port: 443, addresses: [{ address: PUBLIC_ADDRESS, family: 4 }, { address: '2001:db8:1::1', family: 6 }] }])
    expect(lookupImpl).toHaveBeenCalledTimes(1)
  })

  it('gives up on a target that does not answer and survives a refused connection', async () => {
    const hanging = await startProxy({ connectTimeoutMs: 20, connectImpl: () => new net.Socket() })
    expect(await sendRaw(hanging, connectRequest('verein.example.org:443'))).toMatch(/^HTTP\/1\.1 502 /)
    const refused = await startProxy({
      connectImpl: () => {
        const socket = new net.Socket()
        setImmediate(() => socket.destroy(new Error('ECONNREFUSED')))
        return socket
      },
    })
    expect(await sendRaw(refused, connectRequest('verein.example.org:443'))).toMatch(/^HTTP\/1\.1 502 /)
    expect(await sendRaw(refused, connectRequest('verein.example.org:443'))).toMatch(/^HTTP\/1\.1 502 /)
  })

  it('close() ends open tunnels on both sides', async () => {
    const upstreamClosed = vi.fn()
    const target = net.createServer((socket) => { socket.on('error', () => {}); socket.on('close', upstreamClosed) })
    await new Promise<void>((resolve) => { target.listen(0, '127.0.0.1', resolve) })
    const proxy = await startOutboundProxy({ lookupImpl: publicLookup, connectImpl: () => net.connect((target.address() as AddressInfo).port, '127.0.0.1') })
    const client = net.connect(Number(new URL(proxy.server).port), '127.0.0.1', () => client.write(connectRequest('verein.example.org:443')))
    client.on('error', () => {})
    const clientClosed = new Promise<void>((resolve) => { client.on('close', () => resolve()) })
    await new Promise((resolve) => { client.once('data', resolve) })
    await proxy.close()
    await clientClosed
    await new Promise((resolve) => { target.close(resolve) })
    expect(upstreamClosed).toHaveBeenCalled()
  })
})

// Echtes Chromium: Playwright ruft einen Route-Handler nur fuer die erste URL einer Umleitungskette
// auf, der Guard sieht das Umleitungsziel also nie. Ein Doppelgaenger koennte genau das nicht zeigen.
describe('Chromium behind the proxy', () => {
  const START_URL = 'https://verein.example.org/'

  async function openGuardedPage(routes: Record<string, { status?: number; location?: string; html?: string }>) {
    const proxy = await startProxy()
    const browser: Browser = await chromium.launch(proxiedLaunchOptions(proxy.server))
    cleanups.push(() => browser.close())
    const context = await newGuardedContext(browser, {}, publicLookup)
    // Zuletzt registriert, laeuft also vor dem Guard: beantwortet nur die Startadressen ohne Netz.
    for (const [url, { status = 200, location, html = '' }] of Object.entries(routes)) {
      await context.route(url, (route) => route.fulfill({ status, contentType: 'text/html', body: html, headers: location ? { location } : {} }))
    }
    return context.newPage()
  }

  it('never reaches an internal server through a redirected navigation', async () => {
    const internal = await startInternalServer()
    const page = await openGuardedPage({ [START_URL]: { status: 302, location: `${internal.origin}/navigation` } })
    // Muss scheitern: eine angezeigte Fehlerseite des Proxys liefe sonst als Homepage in die Analyse.
    await expect(page.goto(START_URL)).rejects.toThrow()
    expect(internal.hits).toEqual([])
  }, 30_000)

  // Port 80 ohne Portangabe nimmt den Weg ueber die Umleitung auf https; erst der CONNECT lehnt dann ab.
  it('fails a navigation redirected to an internal address on the default http port', async () => {
    const page = await openGuardedPage({ [START_URL]: { status: 302, location: 'http://127.0.0.1/navigation' } })
    await expect(page.goto(START_URL)).rejects.toThrow('ERR_TUNNEL_CONNECTION_FAILED')
  }, 30_000)

  it('never reaches an internal server through a redirected subresource', async () => {
    const internal = await startInternalServer()
    const page = await openGuardedPage({
      [START_URL]: { html: `<img src="${START_URL}logo.png"><iframe src="${START_URL}rahmen"></iframe>` },
      [`${START_URL}logo.png`]: { status: 302, location: `${internal.origin}/bild` },
      [`${START_URL}rahmen`]: { status: 302, location: `${internal.origin}/rahmen` },
    })
    await page.goto(START_URL, { waitUntil: 'load' })
    expect(internal.hits).toEqual([])
  }, 30_000)

  it('does not let WebRTC send packets past the proxy', async () => {
    const packets: Buffer[] = []
    const stun = dgram.createSocket('udp4')
    stun.on('message', (message) => packets.push(message))
    await new Promise<void>((resolve) => { stun.bind(0, '127.0.0.1', resolve) })
    cleanups.push(() => new Promise<void>((resolve) => { stun.close(() => resolve()) }))
    const page = await openGuardedPage({ [START_URL]: { html: '<p>Start</p>' } })
    await page.goto(START_URL)
    await page.evaluate(async (port) => {
      const connection = new RTCPeerConnection({ iceServers: [{ urls: `stun:127.0.0.1:${port}` }] })
      connection.createDataChannel('x')
      await connection.setLocalDescription(await connection.createOffer())
      await new Promise((resolve) => { setTimeout(resolve, 1_500) })
    }, stun.address().port)
    expect(packets).toHaveLength(0)
  }, 30_000)
})
