import { createServer } from 'node:http'
import net, { isIP } from 'node:net'
import type { Duplex } from 'node:stream'
import { OutboundFetchError, systemLookup, type AddressLookup } from '@vereinsfunk/outbound-fetch'
import type { LaunchOptions } from 'playwright'
import { assertNavigableUrl } from './browserGuard.js'

const CONNECT_TIMEOUT_MS = 10_000

export interface OutboundProxy {
  /** Adresse fuer Chromiums Proxy-Einstellung. */
  server: string
  close(): Promise<void>
}

export interface OutboundProxyOptions {
  /** Nur für Tests; sonst die Namensauflösung des Systems. */
  lookupImpl?: AddressLookup
  /** Nur für Tests; sonst eine gewöhnliche TCP-Verbindung. */
  connectImpl?: (options: net.TcpNetConnectOpts) => net.Socket
  connectTimeoutMs?: number
}

/**
 * Lokaler CONNECT-Proxy, ueber den Chromium jede Verbindung aufbaut. Playwright ruft einen
 * Route-Handler nur fuer die erste URL einer Umleitungskette auf; eine oeffentliche Seite koennte den
 * Browser sonst per 302 ins interne Netz schicken. Hier kommt jede Verbindung vorbei, und verbunden
 * wird mit genau der geprueften Adresse, ohne den Namen ein zweites Mal aufzuloesen.
 *
 * Nur https auf Port 443: ein Tunnel zeigt nicht, was in ihm laeuft, und plain http ist auch fuer die
 * Startadresse nicht erlaubt (isAllowedOutboundUrl). Eine http-Adresse wird auf https umgeleitet.
 */
export async function startOutboundProxy(options: OutboundProxyOptions = {}): Promise<OutboundProxy> {
  const { lookupImpl = systemLookup, connectImpl = net.connect, connectTimeoutMs = CONNECT_TIMEOUT_MS } = options
  const sockets = new Set<Duplex>()
  const track = (socket: Duplex) => {
    sockets.add(socket)
    socket.once('close', () => sockets.delete(socket))
    // Abbrueche sind hier der Normalfall (Seite geschlossen); ohne Listener beendeten sie den Prozess.
    socket.on('error', () => {})
  }

  // Viele Websites leiten einmal ueber http um (https -> http://www -> https://www). Der Proxy schickt
  // den Browser gleich auf dieselbe Adresse mit https, ohne je unverschluesselt zu verbinden; geprueft
  // wird sie wie jede andere beim CONNECT. Alles Uebrige bricht ab statt eines 403: dessen Antwort
  // zeigte Chromium als geladene Seite an, und die Analyse liefe mit einem leeren Bild weiter.
  const server = createServer((request, response) => {
    const target = request.headers.upgrade === undefined && URL.canParse(request.url ?? '') ? new URL(request.url!) : null
    if (target?.protocol !== 'http:' || target.port !== '') {
      request.socket.destroy()
      return
    }
    target.protocol = 'https:'
    response.writeHead(307, { location: target.href, connection: 'close' }).end()
  })
  server.on('connection', track)
  server.on('connect', (request, client, head) => {
    void openTunnel(request.url ?? '', client, head)
  })

  async function openTunnel(authority: string, client: Duplex, head: Buffer): Promise<void> {
    let hostname: string
    let addresses: readonly string[] = []
    try {
      const target = new URL(`https://${authority}`)
      if (target.port !== '') throw new OutboundFetchError('blocked_url', `blocked port ${target.port}`)
      hostname = target.hostname.replace(/^\[|]$/g, '')
      await assertNavigableUrl(target.href, async (name) => (addresses = await lookupImpl(name)))
    } catch (error) {
      const unresolvable = error instanceof OutboundFetchError && error.reason === 'request_failed'
      client.end(`HTTP/1.1 ${unresolvable ? '502 Bad Gateway' : '403 Forbidden'}\r\n\r\n`)
      return
    }
    if (client.destroyed) return

    const checked = addresses.map((address) => ({ address, family: isIP(address) }))
    const upstream = connectImpl({
      host: hostname,
      port: 443,
      lookup: (_hostname, { all }, callback) => {
        if (all) callback(null, checked)
        else callback(null, checked[0]!.address, checked[0]!.family)
      },
    })
    track(upstream)
    let connected = false
    upstream.setTimeout(connectTimeoutMs, () => upstream.destroy())
    upstream.once('connect', () => {
      connected = true
      upstream.setTimeout(0)
      client.write('HTTP/1.1 200 Connection Established\r\n\r\n')
      upstream.write(head)
      client.pipe(upstream).pipe(client)
    })
    upstream.once('close', () => {
      if (connected) client.destroy()
      else client.end('HTTP/1.1 502 Bad Gateway\r\n\r\n')
    })
    client.once('close', () => upstream.destroy())
  }

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  return {
    server: `http://127.0.0.1:${(server.address() as net.AddressInfo).port}`,
    async close() {
      const closed = new Promise<void>((resolve) => { server.close(() => resolve()) })
      for (const socket of sockets) socket.destroy()
      await closed
    },
  }
}

/** Startoptionen, mit denen Chromium keinen Weg am Proxy vorbei nimmt. */
export function proxiedLaunchOptions(server: string): LaunchOptions {
  return {
    headless: true,
    // Ohne <-loopback> verbaende sich Chromium mit localhost und 127.0.0.1 weiterhin direkt.
    proxy: { server, bypass: '<-loopback>' },
    // Beides laeuft ueber UDP, das der Proxy nicht vermittelt: WebRTC schickte STUN-Pakete direkt.
    args: ['--force-webrtc-ip-handling-policy=disable_non_proxied_udp', '--disable-quic'],
  }
}
