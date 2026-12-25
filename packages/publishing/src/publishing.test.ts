import { describe, expect, it, vi } from 'vitest'
import { FakeLinkedInOAuthClient, FakeMetaOAuthClient, FakePublisher, FakeTwitterOAuthClient, MetaPublishError, MetaPublisher, RealMetaOAuthClient, type Platform, type PublicationInput } from './index.js'

function publicationInput(overrides: Partial<PublicationInput> = {}): PublicationInput {
  return {
    publicationId: 'pub-1',
    postVersionId: 'version-1',
    socialConnectionId: 'connection-1',
    platform: 'instagram',
    caption: 'Ein Test',
    media: [{ derivativeId: 'derivative-1', sha256: 'a'.repeat(64), mimeType: 'image/jpeg', grantUrl: 'https://example.invalid/grant', role: 'primary' }],
    idempotencyKey: 'publish:pub-1:instagram:version-1',
    ...overrides,
  }
}

describe('fake publisher', () => {
  it('returns the same publication for a retry', async () => {
    const publisher = new FakePublisher()
    const input = publicationInput()
    expect(await publisher.publish(input)).toEqual(await publisher.publish(input))
  })

  // Paket 045: X (280) und LinkedIn (3000) sind die echten Plattform-Maxima -- vorher gab es nur
  // die Zweiteilung Instagram (2200) / "alles andere" (63206, Facebooks Grenze).
  it.each([
    ['instagram', 2_200],
    ['facebook', 63_206],
    ['twitter', 280],
    ['linkedin', 3_000],
  ] as const)('enforces the %s caption limit (%d characters)', async (platform, limit) => {
    const publisher = new FakePublisher()
    const tooLong = publicationInput({ platform, caption: 'x'.repeat(limit + 1), media: [] })
    const result = await publisher.validate(tooLong)
    expect(result.valid).toBe(false)
    expect(result.errors[0]).toContain(`${limit} characters`)
  })

  // Paket 045: nur Instagram verlangt technisch zwingend ein Bild -- Facebooks bisheriger
  // unconditional-Foto-Zwang war eine Einschraenkung dieses Adapters, keine echte API-Grenze.
  it('requires media only for instagram', async () => {
    const publisher = new FakePublisher()
    expect((await publisher.validate(publicationInput({ platform: 'instagram', media: [] }))).valid).toBe(false)
    for (const platform of ['facebook', 'twitter', 'linkedin'] as const) {
      expect((await publisher.validate(publicationInput({ platform, media: [] }))).valid).toBe(true)
    }
  })
})

describe('MetaPublisher', () => {
  function publisher(fetchImpl: typeof fetch) {
    return new MetaPublisher({ graphVersion: 'v21.0', accessToken: 'token', instagramAccountId: 'ig-1', facebookPageId: 'page-1', fetch: fetchImpl })
  }

  it('posts a Facebook page update without media to /feed using the message field', async () => {
    const fetchImpl = vi.fn(async () => Response.json({ id: 'post-1' })) as unknown as typeof fetch
    await publisher(fetchImpl).publish(publicationInput({ platform: 'facebook', media: [] }))
    const [url, init] = (fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls[0] as [string, RequestInit]
    expect(url).toContain('/page-1/feed')
    expect(String(init.body)).toContain('message=')
    expect(String(init.body)).not.toContain('url=')
  })

  it('posts a Facebook page update with media to /photos using the caption field', async () => {
    const fetchImpl = vi.fn(async () => Response.json({ id: 'post-1' })) as unknown as typeof fetch
    await publisher(fetchImpl).publish(publicationInput({ platform: 'facebook' }))
    const [url, init] = (fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls[0] as [string, RequestInit]
    expect(url).toContain('/page-1/photos')
    expect(String(init.body)).toContain('caption=')
  })

  it('rejects a platform it does not implement (Twitter/LinkedIn are separate adapters)', async () => {
    const result = await publisher(vi.fn()).validate(publicationInput({ platform: 'twitter' as Platform }))
    expect(result.valid).toBe(false)
  })

  // Plan 047, PR 2: mehrere Fotos brauchen bei Instagram einen zweistufigen Graph-API-Fluss --
  // je Foto ein eigener Karussell-Item-Container, danach ein uebergeordneter CAROUSEL-Container,
  // der alle referenziert, erst dessen media_publish liefert die endgueltige, veroeffentlichte ID.
  it('builds an Instagram carousel from multiple photos before publishing the parent container', async () => {
    const calls: [string, RequestInit][] = []
    const fetchImpl = vi.fn(async (url: string, init: RequestInit) => {
      if (url.includes('fields=status_code')) return Response.json({ status_code: 'FINISHED' })
      calls.push([url, init])
      if (calls.length <= 3) return Response.json({ id: `item-${calls.length}` })
      if (calls.length === 4) return Response.json({ id: 'container-1' })
      return Response.json({ id: 'published-1' })
    }) as unknown as typeof fetch
    const media = [
      { derivativeId: 'd1', sha256: 'a'.repeat(64), mimeType: 'image/jpeg', grantUrl: 'https://example.invalid/1', role: 'primary' as const },
      { derivativeId: 'd2', sha256: 'b'.repeat(64), mimeType: 'image/jpeg', grantUrl: 'https://example.invalid/2', role: 'slide' as const },
      { derivativeId: 'd3', sha256: 'c'.repeat(64), mimeType: 'image/jpeg', grantUrl: 'https://example.invalid/3', role: 'slide' as const },
    ]
    const result = await publisher(fetchImpl).publish(publicationInput({ media }))
    // 3 Item-Container + 1 uebergeordneter CAROUSEL-Container + 1 media_publish.
    expect(calls).toHaveLength(5)
    for (const [index, [url, init]] of calls.slice(0, 3).entries()) {
      expect(url).toContain('/ig-1/media')
      expect(String(init.body)).toContain(`image_url=${encodeURIComponent(media[index]!.grantUrl)}`)
      expect(String(init.body)).toContain('is_carousel_item=true')
    }
    const [containerUrl, containerInit] = calls[3]!
    expect(containerUrl).toContain('/ig-1/media')
    expect(String(containerInit.body)).toContain('media_type=CAROUSEL')
    expect(String(containerInit.body)).toContain('children=item-1%2Citem-2%2Citem-3')
    const [publishUrl, publishInit] = calls[4]!
    expect(publishUrl).toContain('/ig-1/media_publish')
    expect(String(publishInit.body)).toContain('creation_id=container-1')
    // Die ausgefuehrten Schritte gehoeren zum Ergebnis, damit die Route sie auditieren kann.
    expect(result).toEqual({
      externalId: 'published-1', status: 'published',
      completedSteps: [
        { label: 'carousel item creation', externalId: 'item-1' },
        { label: 'carousel item creation', externalId: 'item-2' },
        { label: 'carousel item creation', externalId: 'item-3' },
        { label: 'carousel container creation', externalId: 'container-1' },
        { label: 'carousel publish', externalId: 'published-1' },
      ],
    })
  })

  it('stops an Instagram carousel build if a single item container fails, without publishing anything', async () => {
    const fetchImpl = vi.fn(async () => new Response('', { status: 400 })) as unknown as typeof fetch
    const media = [
      { derivativeId: 'd1', sha256: 'a'.repeat(64), mimeType: 'image/jpeg', grantUrl: 'https://example.invalid/1', role: 'primary' as const },
      { derivativeId: 'd2', sha256: 'b'.repeat(64), mimeType: 'image/jpeg', grantUrl: 'https://example.invalid/2', role: 'slide' as const },
    ]
    await expect(publisher(fetchImpl).publish(publicationInput({ media }))).rejects.toThrow(/carousel item creation failed \(400\)/)
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  // Code-Review zu diesem PR: Meta bietet fuer die Content-Publishing-Endpunkte keine
  // Idempotenzkennung, input.idempotencyKey laesst sich also nicht durchreichen. Bricht der Ablauf
  // nach den ersten Schritten ab, existieren deren Objekte bei Meta trotzdem -- der Fehler muss
  // ihre IDs nach aussen tragen, sonst ist nicht mehr feststellbar, was dort liegt.
  it('carries the already created external IDs when a later carousel step fails', async () => {
    let calls = 0
    const fetchImpl = vi.fn(async () => {
      calls += 1
      // Beide Item-Container entstehen, erst der uebergeordnete CAROUSEL-Container scheitert.
      return calls <= 2 ? Response.json({ id: `item-${calls}` }) : new Response('', { status: 500 })
    }) as unknown as typeof fetch
    const media = [
      { derivativeId: 'd1', sha256: 'a'.repeat(64), mimeType: 'image/jpeg', grantUrl: 'https://example.invalid/1', role: 'primary' as const },
      { derivativeId: 'd2', sha256: 'b'.repeat(64), mimeType: 'image/jpeg', grantUrl: 'https://example.invalid/2', role: 'slide' as const },
    ]
    const error = await publisher(fetchImpl).publish(publicationInput({ media })).catch((err: unknown) => err)
    expect(error).toBeInstanceOf(MetaPublishError)
    expect((error as MetaPublishError).completedSteps).toEqual([
      { label: 'carousel item creation', externalId: 'item-1' },
      { label: 'carousel item creation', externalId: 'item-2' },
    ])
    // Die Botschaft bleibt unveraendert -- die Route liest den HTTP-Status daraus, um
    // retry-faehig (5xx) von nicht retry-faehig (4xx) zu unterscheiden.
    expect((error as MetaPublishError).message).toMatch(/carousel container creation failed \(500\)/)
  })

  it('carries the created container ID when a single-photo Instagram media_publish fails', async () => {
    let calls = 0
    const fetchImpl = vi.fn(async (url: string) => {
      if (url.includes('fields=status_code')) return Response.json({ status_code: 'FINISHED' })
      calls += 1
      return calls === 1 ? Response.json({ id: 'container-1' }) : new Response('', { status: 500 })
    }) as unknown as typeof fetch
    const error = await publisher(fetchImpl).publish(publicationInput()).catch((err: unknown) => err)
    expect(error).toBeInstanceOf(MetaPublishError)
    expect((error as MetaPublishError).completedSteps).toEqual([{ label: 'publish request', externalId: 'container-1' }])
    expect((error as MetaPublishError).message).toMatch(/media_publish failed \(500\)/)
  })

  it('carries the already uploaded Facebook photo IDs when the feed post fails', async () => {
    let calls = 0
    const fetchImpl = vi.fn(async () => {
      calls += 1
      return calls <= 2 ? Response.json({ id: `photo-${calls}` }) : new Response('', { status: 500 })
    }) as unknown as typeof fetch
    const media = [
      { derivativeId: 'd1', sha256: 'a'.repeat(64), mimeType: 'image/jpeg', grantUrl: 'https://example.invalid/1', role: 'primary' as const },
      { derivativeId: 'd2', sha256: 'b'.repeat(64), mimeType: 'image/jpeg', grantUrl: 'https://example.invalid/2', role: 'slide' as const },
    ]
    const error = await publisher(fetchImpl).publish(publicationInput({ platform: 'facebook', media })).catch((err: unknown) => err)
    expect((error as MetaPublishError).completedSteps.map((step) => step.externalId)).toEqual(['photo-1', 'photo-2'])
  })

  // Systemgrenze zum Provider: eine 200-Antwort ohne brauchbare id darf nicht als Erfolg
  // durchgehen -- sonst landete `undefined` als provider_publication_id in der Datenbank.
  it.each([
    ['ein fehlendes id-Feld', {}],
    ['eine leere id', { id: '' }],
    ['eine id, die keine Zeichenkette ist', { id: 12_345 }],
  ])('rejects a Graph API response with %s', async (_name, payload) => {
    const fetchImpl = vi.fn(async () => Response.json(payload)) as unknown as typeof fetch
    await expect(publisher(fetchImpl).publish(publicationInput())).rejects.toThrow(/did not contain an ID; reconcile before retrying/)
  })

  // Facebook kennt keinen eigenen Karussell-Typ -- ein Mehrfoto-Beitrag laeuft ueber mehrere
  // unveroeffentlichte Fotos (POST .../photos?published=false), die per attached_media an einen
  // einzigen Feed-Post gehaengt werden. Der Feed-Aufruf liefert direkt die endgueltige Post-ID.
  it('builds a Facebook multi-photo post from unpublished photos attached to one feed post', async () => {
    const calls: [string, RequestInit][] = []
    const fetchImpl = vi.fn(async (url: string, init: RequestInit) => {
      calls.push([url, init])
      if (calls.length <= 2) return Response.json({ id: `photo-${calls.length}` })
      return Response.json({ id: 'post-1' })
    }) as unknown as typeof fetch
    const media = [
      { derivativeId: 'd1', sha256: 'a'.repeat(64), mimeType: 'image/jpeg', grantUrl: 'https://example.invalid/1', role: 'primary' as const },
      { derivativeId: 'd2', sha256: 'b'.repeat(64), mimeType: 'image/jpeg', grantUrl: 'https://example.invalid/2', role: 'slide' as const },
    ]
    const result = await publisher(fetchImpl).publish(publicationInput({ platform: 'facebook', media }))
    expect(calls).toHaveLength(3)
    expect(calls[0]![0]).toContain('/page-1/photos'); expect(String(calls[0]![1].body)).toContain('published=false')
    expect(calls[1]![0]).toContain('/page-1/photos')
    const [feedUrl, feedInit] = calls[2]!
    expect(feedUrl).toContain('/page-1/feed')
    expect(String(feedInit.body)).toContain(`attached_media%5B0%5D=${encodeURIComponent(JSON.stringify({ media_fbid: 'photo-1' }))}`)
    expect(String(feedInit.body)).toContain(`attached_media%5B1%5D=${encodeURIComponent(JSON.stringify({ media_fbid: 'photo-2' }))}`)
    expect(result).toEqual({
      externalId: 'post-1', status: 'published',
      completedSteps: [
        { label: 'unpublished photo upload', externalId: 'photo-1' },
        { label: 'unpublished photo upload', externalId: 'photo-2' },
        { label: 'multi-photo feed post', externalId: 'post-1' },
      ],
    })
  })
})

describe('RealMetaOAuthClient', () => {
  function client(fetchImpl: typeof fetch) {
    return new RealMetaOAuthClient({ appId: 'app-id', appSecret: 'app-secret', graphVersion: 'v21.0', fetch: fetchImpl })
  }

  it('builds an authorization URL with state, redirect_uri and platform-specific scopes', () => {
    const url = new URL(client(vi.fn()).authorizationUrl({ state: 'nonce-1', redirectUri: 'https://api.example.org/callback', platform: 'instagram' }))
    expect(url.searchParams.get('client_id')).toBe('app-id')
    expect(url.searchParams.get('state')).toBe('nonce-1')
    expect(url.searchParams.get('redirect_uri')).toBe('https://api.example.org/callback')
    expect(url.searchParams.get('scope')).toContain('instagram_content_publish')
  })

  it('rejects a failed code exchange instead of returning a partial token', async () => {
    const fetchImpl = vi.fn(async () => new Response('', { status: 400 })) as unknown as typeof fetch
    await expect(client(fetchImpl).exchangeCode('bad-code', 'https://api.example.org/callback')).rejects.toThrow(/failed/)
  })

  it('parses the access token from a successful code exchange', async () => {
    const fetchImpl = vi.fn(async () => Response.json({ access_token: 'short-token', expires_in: 3600 })) as unknown as typeof fetch
    const result = await client(fetchImpl).exchangeCode('code', 'https://api.example.org/callback')
    expect(result).toEqual({ accessToken: 'short-token', expiresInSeconds: 3600 })
  })

  // URLs landen in Proxy-, Server- und Fehlerlogs -- appSecret und Zugriffstoken duerfen deshalb
  // nur im POST-Body bzw. im Authorization-Header stehen, nie als Query-Parameter.
  it('sends the app secret in the request body and never in the URL', async () => {
    const fetchImpl = vi.fn(async () => Response.json({ access_token: 'short-token' })) as unknown as typeof fetch
    await client(fetchImpl).exchangeCode('code', 'https://api.example.org/callback')
    const [url, init] = (fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls[0] as [string, RequestInit]
    expect(url).not.toContain('app-secret')
    expect(init.method).toBe('POST')
    expect(String(init.body)).toContain('client_secret=app-secret')
    expect(init.signal).toBeInstanceOf(AbortSignal)
  })

  it('sends the access token as a bearer header and never in the URL', async () => {
    const fetchImpl = vi.fn(async () => Response.json({ data: [] })) as unknown as typeof fetch
    await client(fetchImpl).listAvailableAccounts('user-token', 'facebook')
    await client(fetchImpl).verifyToken('user-token')
    for (const [url, init] of (fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls as [string, RequestInit][]) {
      expect(url).not.toContain('user-token')
      expect((init.headers as Record<string, string>).authorization).toBe('Bearer user-token')
      expect(init.signal).toBeInstanceOf(AbortSignal)
    }
  })

  it.each([[429], [500], [503]])('does not judge the token when Meta answers %d', async (status) => {
    const fetchImpl = vi.fn(async () => new Response('', { status })) as unknown as typeof fetch
    await expect(client(fetchImpl).verifyToken('user-token')).rejects.toThrow(`(${status})`)
  })

  it.each([[200, true], [400, false], [401, false], [403, false]])('reads %d as valid: %s', async (status, valid) => {
    const fetchImpl = vi.fn(async () => new Response('{}', { status })) as unknown as typeof fetch
    await expect(client(fetchImpl).verifyToken('user-token')).resolves.toEqual({ valid })
  })

  it('aborts a Meta call that exceeds the configured timeout', async () => {
    const hangingFetch = vi.fn((_url: string, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => init?.signal?.addEventListener('abort', () => reject(new Error('aborted')))),
    ) as unknown as typeof fetch
    const timingOutClient = new RealMetaOAuthClient({ appId: 'app-id', appSecret: 'app-secret', graphVersion: 'v21.0', timeoutMs: 10, fetch: hangingFetch })
    await expect(timingOutClient.exchangeCode('code', 'https://api.example.org/callback')).rejects.toThrow()
  })

  it('maps facebook pages and instagram business accounts from /me/accounts', async () => {
    const fetchImpl = vi.fn(async () =>
      Response.json({
        data: [
          { id: 'page-1', name: 'SV Nordstadt', access_token: 'page-token-1', instagram_business_account: { id: 'ig-1', username: 'sv_nordstadt' } },
        ],
      }),
    ) as unknown as typeof fetch
    expect(await client(fetchImpl).listAvailableAccounts('user-token', 'facebook')).toEqual([
      { externalAccountId: 'page-1', displayName: 'SV Nordstadt', pageAccessToken: 'page-token-1' },
    ])
    expect(await client(fetchImpl).listAvailableAccounts('user-token', 'instagram')).toEqual([
      { externalAccountId: 'ig-1', displayName: 'sv_nordstadt', pageAccessToken: 'page-token-1' },
    ])
  })

  it('skips a page without an instagram business account when listing for instagram', async () => {
    const fetchImpl = vi.fn(async () => Response.json({ data: [{ id: 'page-1', name: 'SV Nordstadt', access_token: 'page-token-1' }] })) as unknown as typeof fetch
    expect(await client(fetchImpl).listAvailableAccounts('user-token', 'instagram')).toEqual([])
  })
})

describe('FakeMetaOAuthClient', () => {
  it('returns the configured accounts for the requested platform only', async () => {
    const fake = new FakeMetaOAuthClient({
      instagram: [{ externalAccountId: 'ig-1', displayName: 'sv_nordstadt', pageAccessToken: 'token' }],
      facebook: [],
    })
    expect(await fake.listAvailableAccounts('token', 'instagram')).toHaveLength(1)
    expect(await fake.listAvailableAccounts('token', 'facebook')).toHaveLength(0)
  })
})

// Paket 045: nur die Fake-Implementierungen sind Teil dieses Pakets -- Real*/Publisher folgen in
// eigenen PRs (plans/045), sobald echte Entwickler-Zugaenge vorliegen.
describe('FakeTwitterOAuthClient', () => {
  it('returns exactly the configured account (X hat kein Seiten-Konzept)', async () => {
    const fake = new FakeTwitterOAuthClient([{ externalAccountId: 'x-1', displayName: 'sv_nordstadt', accessToken: 'token' }])
    expect(await fake.listAvailableAccounts()).toEqual([{ externalAccountId: 'x-1', displayName: 'sv_nordstadt', accessToken: 'token' }])
  })
})

describe('FakeLinkedInOAuthClient', () => {
  it('returns the configured organization pages', async () => {
    const fake = new FakeLinkedInOAuthClient([{ externalAccountId: 'org-1', displayName: 'SV Nordstadt', accessToken: 'token' }])
    expect(await fake.listAvailableAccounts()).toEqual([{ externalAccountId: 'org-1', displayName: 'SV Nordstadt', accessToken: 'token' }])
  })
})
