import { describe, expect, it, vi } from 'vitest'
import { MetaPublishError, MetaPublisher, type PublicationInput } from './index.js'

const photo = (id: string) => ({ derivativeId: id, sha256: 'a'.repeat(64), mimeType: 'image/jpeg', grantUrl: `https://example.invalid/${id}`, role: 'primary' as const })

function input(photos: number): PublicationInput {
  return {
    publicationId: 'pub-1', postVersionId: 'version-1', socialConnectionId: 'connection-1', platform: 'instagram', caption: 'Ein Test',
    media: Array.from({ length: photos }, (_, index) => photo(`d${index + 1}`)), idempotencyKey: 'publish:pub-1:instagram:version-1',
  }
}

/** Meta mit einer Folge von Antworten auf die Statusabfrage; die letzte gilt fuer alle weiteren. */
function meta(statuses: (() => Response)[]) {
  const urls: string[] = []
  let writes = 0
  let queries = 0
  const fetchImpl = vi.fn(async (url: string) => {
    urls.push(url)
    if (url.includes('fields=status_code')) return statuses[Math.min(queries++, statuses.length - 1)]!()
    writes += 1
    return Response.json({ id: url.endsWith('/media_publish') ? 'published-1' : `object-${writes}` })
  })
  const delay = vi.fn(async () => {})
  const publisher = new MetaPublisher({ graphVersion: 'v21.0', accessToken: 'token', instagramAccountId: 'ig-1', fetch: fetchImpl as unknown as typeof fetch, delay })
  return { publisher, urls, delay, fetchImpl, published: () => urls.some((url) => url.endsWith('/media_publish')) }
}

const status = (code: string) => () => Response.json({ status_code: code, id: 'object-1' })
const http = (code: number) => () => new Response('', { status: code })

// media_publish auf einen Container, den Meta noch verarbeitet, scheitert mit einem 4xx -- die Route
// hielte das fuer eine falsche Eingabe.
describe.each([['ein Foto', 1, 'object-1'], ['ein Karussell', 2, 'object-3']])('Instagram container status, %s', (_name, photos, containerId) => {
  it('publishes only once Meta reports the container as finished', async () => {
    const { publisher, urls, delay, fetchImpl } = meta([status('IN_PROGRESS'), status('IN_PROGRESS'), status('FINISHED')])
    await expect(publisher.publish(input(photos))).resolves.toMatchObject({ externalId: 'published-1', status: 'published' })
    const queries = urls.filter((url) => url.includes('fields=status_code'))
    expect(queries).toHaveLength(3)
    expect(queries[0]).toBe(`https://graph.facebook.com/v21.0/${containerId}?fields=status_code`)
    expect(urls.at(-1)).toContain('/media_publish')
    expect(delay).toHaveBeenCalledTimes(2)
    const [, init] = fetchImpl.mock.calls[urls.indexOf(queries[0]!)] as unknown as [string, RequestInit]
    expect(init.headers).toMatchObject({ authorization: 'Bearer token' })
    expect(init.signal).toBeInstanceOf(AbortSignal)
  })

  it.each([
    ['429', http(429)],
    ['503', http(503)],
    ['einen Netzwerkfehler', () => { throw new TypeError('fetch failed') }],
    ['eine unlesbare Antwort', () => new Response('<html>')],
  ])('keeps asking after %s on the status query', async (_case, answer) => {
    const { publisher } = meta([answer, status('FINISHED')])
    await expect(publisher.publish(input(photos))).resolves.toMatchObject({ externalId: 'published-1' })
  })

  it.each([
    ['ERROR', status('ERROR')],
    ['EXPIRED', status('EXPIRED')],
    ['einem dauerhaft laufenden Container', status('IN_PROGRESS')],
  ])('does not publish on %s and reports that nothing went out, with the container', async (_case, answer) => {
    const { publisher, published } = meta([answer])
    const error = await publisher.publish(input(photos)).catch((err: unknown) => err)
    expect(error).toBeInstanceOf(MetaPublishError)
    expect((error as MetaPublishError).completedSteps.at(-1)?.externalId).toBe(containerId)
    expect((error as MetaPublishError).nothingPublished).toBe(true)
    expect(published()).toBe(false)
  })

  it('leaves the outcome open when media_publish itself does not answer', async () => {
    const { publisher, fetchImpl } = meta([status('FINISHED')])
    const answer = fetchImpl.getMockImplementation()!
    fetchImpl.mockImplementation(async (url) => { if (url.endsWith('/media_publish')) throw new TypeError('fetch failed'); return answer(url) })
    await expect(publisher.publish(input(photos))).rejects.toMatchObject({ nothingPublished: false })
  })

  it('stops at once when Meta refuses the status query', async () => {
    const { publisher, published, delay } = meta([http(400)])
    await expect(publisher.publish(input(photos))).rejects.toThrow('(400)')
    expect(delay).not.toHaveBeenCalled()
    expect(published()).toBe(false)
  })
})
