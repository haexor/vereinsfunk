import sharp from 'sharp'
import { describe, expect, it } from 'vitest'
import { MIA, MIA_PHOTO, NOAH, OLE, OLE_PHOTO, consent, content, photo, startCards, withPhoto } from './__fixtures__/cards.js'
import { TEAM_ID, USER_ID, organizationManagerRoleProvider } from './testSupport.js'

// specs/012-card-creator: Kartenfotos liegen privat und nur mit gueltiger Einwilligung im Speicher.
const photosUrl = (personId = MIA) => `/v1/teams/${TEAM_ID}/card-photos/${personId}`
const image = (width: number, height: number) => sharp({ create: { width, height, channels: 4, background: { r: 200, g: 20, b: 20, alpha: 0.5 } } })
const jpeg = await image(600, 800).jpeg().withExif({ IFD0: { Copyright: 'geheim' } }).toBuffer()
const smallPng = await image(300, 300).png().toBuffer()
const png = await image(600, 800).png().toBuffer()

function form(parts: Record<string, Buffer>) {
  const data = new FormData()
  for (const [name, buffer] of Object.entries(parts)) data.append(name, new Blob([new Uint8Array(buffer)]), name)
  return data
}

describe('POST /v1/teams/:teamId/card-photos/:personId', () => {
  it('stores photo and cutout privately, without metadata, and audits it', async () => {
    const { call, files, tables, audit } = await startCards({ change: (given) => { given.card_photos = [] } })
    const { statusCode, body } = await call('POST', photosUrl(), form({ original: jpeg, cutout: png }))
    expect(statusCode).toBe(201)
    expect(body).toMatchObject({ width: 600, height: 800, url: expect.stringContaining('card-photos'), cutoutUrl: expect.stringContaining('cutout') })
    expect(tables.card_photos).toMatchObject([{ directory_person_id: MIA }])
    expect(tables.card_photos![0]!.size_bytes).toBe([...files.values()].reduce((sum, file) => sum + file.length, 0))
    expect(files.size).toBe(2)
    for (const file of files.values()) {
      const { format, exif } = await sharp(file).metadata()
      expect([format, exif]).toEqual(['webp', undefined])
    }
    expect(audit()).toEqual(['card_photo.uploaded'])
  })

  it('turns a photo upright and limits its size', async () => {
    const { call } = await startCards()
    const sideways = await image(3000, 1500).jpeg().withMetadata({ orientation: 6 }).toBuffer()
    expect((await call('POST', photosUrl(), form({ original: sideways }))).body).toMatchObject({ width: 1024, height: 2048, cutoutUrl: null })
  })

  it.each([
    ['without consent', MIA, 409, 'consent_missing'],
    ['of a person who left', NOAH, 409, 'person_left'],
    ['of a person in another team', OLE, 409, 'person_not_in_team'],
  ])('refuses a photo %s and stores nothing', async (_case, personId, status, error) => {
    const { call, files } = await startCards({ change: (tables) => { tables.consent_records = []; tables.card_photos = [] } })
    const { statusCode, body } = await call('POST', photosUrl(personId), form({ original: jpeg }))
    expect([statusCode, body.error]).toEqual([status, error])
    expect(files.size).toBe(0)
  })

  it.each([
    ['a file that is no image', { original: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>') }],
    ['a damaged image', { original: jpeg.subarray(0, 400) }],
    ['a cutout of another size', { original: jpeg, cutout: smallPng }],
  ])('refuses %s', async (_case, parts) => {
    const { call, files } = await startCards()
    const { statusCode, body } = await call('POST', photosUrl(), form(parts as Record<string, Buffer>))
    expect([statusCode, body.error]).toEqual([422, 'invalid_photo'])
    expect(files.size).toBe(4)
  })

  it('refuses a request without a photo, and a player', async () => {
    expect((await (await startCards()).call('POST', photosUrl(), form({ cutout: png }))).statusCode).toBe(400)
    expect((await (await startCards({ roles: ['player'] })).call('POST', photosUrl(), form({ original: jpeg }))).statusCode).toBe(403)
  })

  const five = (used: number) => ({ change: (tables: Record<string, Record<string, unknown>[]>) => {
    const ids = [1, 2, 3, 4, 5].map((n) => `12000000-6000-4000-8000-00000000000${n}`)
    tables.card_photos = ids.map((photoId, index) => photo(photoId, MIA, { created_at: `2026-0${index + 1}-01T00:00:00+00:00` }))
    tables.player_cards![0]!.draft = content()
    tables.player_card_versions = ids.slice(0, used).map((photoId, index) => ({ id: photoId, organization_id: tables.player_cards![0]!.organization_id, card_id: tables.player_cards![0]!.id, number: index + 1, content: withPhoto(photoId), created_at: '2026-12-31T10:00:00+00:00' }))
  } })

  it('replaces the oldest photo no card uses when the person has five', async () => {
    const { call, tables, files } = await startCards(five(2))
    expect((await call('POST', photosUrl(), form({ original: jpeg }))).statusCode).toBe(201)
    expect(tables.card_photos).toHaveLength(5)
    expect(tables.card_photos!.map((row) => String(row.id).at(-1)).slice(0, 4)).toEqual(['1', '2', '4', '5'])
    expect([...files.keys()].some((path) => path.includes('000000000003'))).toBe(false)
  })

  it('refuses a sixth photo while cards use all five', async () => {
    const { call, tables } = await startCards(five(5))
    const { statusCode, body } = await call('POST', photosUrl(), form({ original: jpeg }))
    expect([statusCode, body.error]).toEqual([409, 'photo_limit_reached'])
    expect(tables.card_photos).toHaveLength(5)
  })

  it('keeps the photo it would replace when the upload fails', async () => {
    const { call, client, tables } = await startCards(five(2))
    const from = client.storage.from.bind(client.storage)
    client.storage.from = ((bucket: string) => ({ ...from(bucket), upload: async () => ({ data: null, error: new Error('storage down') }) })) as unknown as typeof client.storage.from
    expect((await call('POST', photosUrl(), form({ original: jpeg }))).statusCode).toBe(500)
    expect(tables.card_photos!.map((row) => String(row.id).at(-1))).toEqual(['1', '2', '3', '4', '5'])
  })

  it('leaves a photo alone that someone else is uploading right now', async () => {
    const { call, tables } = await startCards({ change: (given) => {
      five(4).change(given)
      given.card_photos![4]!.created_at = new Date().toISOString()
    } })
    const { statusCode, body } = await call('POST', photosUrl(), form({ original: jpeg }))
    expect([statusCode, body.error]).toEqual([409, 'photo_limit_reached'])
    expect(tables.card_photos).toHaveLength(5)
  })

  it('replaces a photo the same person uploaded a moment ago and no longer uses', async () => {
    const { call, tables } = await startCards({ change: (given) => {
      five(4).change(given)
      Object.assign(given.card_photos![4]!, { created_at: new Date().toISOString(), created_by: USER_ID })
    } })
    expect((await call('POST', photosUrl(), form({ original: jpeg }))).statusCode).toBe(201)
    expect(tables.card_photos!.map((row) => String(row.id).at(-1)).slice(0, 4)).toEqual(['1', '2', '3', '4'])
    expect(tables.card_photos).toHaveLength(5)
  })

  it('never makes room by deleting a photo newer than its own', async () => {
    const { call, client, tables } = await startCards({ change: (given) => {
      five(4).change(given)
      given.card_photos!.pop()
    } })
    const newer = photo('12000000-6000-4000-8000-000000000009', MIA, { created_at: new Date(Date.now() + 60_000).toISOString(), created_by: USER_ID })
    const from = client.storage.from.bind(client.storage)
    client.storage.from = ((bucket: string) => ({ ...from(bucket), upload: async (path: string, body: Buffer) => { tables.card_photos!.push(newer); return from(bucket).upload(path, body) } })) as unknown as typeof client.storage.from
    expect((await call('POST', photosUrl(), form({ original: jpeg }))).statusCode).toBe(201)
    expect(tables.card_photos!.some((row) => row.id === newer.id)).toBe(true)
  })

  it('leaves no file behind when its entry disappeared during the upload', async () => {
    const { call, client, files, tables } = await startCards({ change: (given) => { given.card_photos = [] } })
    const from = client.storage.from.bind(client.storage)
    client.storage.from = ((bucket: string) => ({ ...from(bucket), upload: async (path: string, body: Buffer) => { tables.card_photos = []; return from(bucket).upload(path, body) } })) as unknown as typeof client.storage.from
    expect((await call('POST', photosUrl(), form({ original: jpeg }))).statusCode).toBe(409)
    expect(files.size).toBe(0)
  })

  it('reports success when only making room fails', async () => {
    let isBroken = false
    const { call, client, tables } = await startCards(five(2))
    const from = client.from.bind(client)
    client.from = ((table: string) => { if (table === 'player_cards' && tables.card_photos!.length === 6) { isBroken = true; throw new Error('database down') } return from(table) }) as typeof client.from
    expect((await call('POST', photosUrl(), form({ original: jpeg }))).statusCode).toBe(201)
    expect([isBroken, tables.card_photos!.length]).toEqual([true, 6])
  })

  it('refuses a photo when the storage of the club is used up', async () => {
    const { call, files, tables } = await startCards({ isStorageFull: true })
    const before = files.size
    const { statusCode, body } = await call('POST', photosUrl(), form({ original: jpeg }))
    expect([statusCode, body.error]).toEqual([409, 'storage_limit_reached'])
    expect([files.size, tables.card_photos!.length]).toEqual([before, 2])
  })

  it('keeps nothing when the consent is withdrawn during the upload', async () => {
    const { call, files, tables } = await startCards({
      change: (given) => { given.card_photos = [] },
      beforeWrite: (table, given) => { if (table === 'card_photos') given.consent_records = [] },
    })
    const { statusCode, body } = await call('POST', photosUrl(), form({ original: jpeg }))
    expect([statusCode, body.error]).toEqual([409, 'consent_missing'])
    expect([files.size, tables.card_photos]).toEqual([0, []])
  })
})

describe('withdrawn consent and deleted people', () => {
  const revoke = async (records: Record<string, unknown>[]) => {
    const started = await startCards({ app: { roleProvider: organizationManagerRoleProvider }, change: (tables) => { tables.consent_records = records } })
    const response = await started.call('POST', `/v1/consents/${records[0]!.id as string}/revoke`, { revokedBy: 'guardian' })
    return { ...started, statusCode: response.statusCode }
  }

  it('deletes the photos of the person when the consent is withdrawn', async () => {
    const { statusCode, files, tables } = await revoke([consent(MIA)])
    expect(statusCode).toBe(200)
    expect(tables.card_photos!.map((row) => row.id)).toEqual([OLE_PHOTO])
    expect([...files.keys()].some((path) => path.includes(MIA_PHOTO))).toBe(false)
  })

  it('keeps them while another consent still covers photos', async () => {
    const { tables } = await revoke([consent(MIA), consent(MIA)])
    expect(tables.card_photos).toHaveLength(2)
  })

  it('deletes them when a new consent replaces the old one and no longer covers photos', async () => {
    const supersede = async (mediaKinds: string[], signedAt = '2026-06-01', others: Record<string, unknown>[] = []) => {
      const old = consent(MIA)
      const { call, tables } = await startCards({ app: { roleProvider: organizationManagerRoleProvider }, change: (given) => { given.consent_records = [old, ...others]; given.policy_settings = [] } })
      const { statusCode } = await call('POST', `/v1/consents/${old.id}/supersede`, {
        scopeStructured: { ...old.scope_structured, mediaKinds }, signedAt, signerRole: 'guardian', guardianConfirmed: true,
      })
      return [statusCode, tables.card_photos!.length]
    }
    expect(await supersede(['video'])).toEqual([201, 1])
    expect(await supersede(['photo'])).toEqual([201, 2])
    // Sie gilt erst spaeter: Die Fotos sind bis dahin ausgeblendet, aber nicht weg.
    const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10)
    expect(await supersede(['photo'], tomorrow)).toEqual([201, 2])
    expect(await supersede(['video'], tomorrow)).toEqual([201, 1])
    // Eine andere Einwilligung erlaubt sie heute noch.
    const today = consent(MIA, { valid_until: new Date(Date.now() + 60_000).toISOString() })
    expect(await supersede(['video'], new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10), [today])).toEqual([201, 2])
  })

  it('keeps them for another consent that starts later', async () => {
    const tomorrow = new Date(Date.now() + 86_400_000).toISOString()
    const { tables } = await revoke([consent(MIA), consent(MIA, { valid_from: tomorrow })])
    expect(tables.card_photos).toHaveLength(2)
  })

  it('does not count another consent that has run out since the new one was signed', async () => {
    const old = consent(MIA)
    const expired = consent(MIA, { valid_until: '2026-07-01T00:00:00Z' })
    const { call, tables } = await startCards({ app: { roleProvider: organizationManagerRoleProvider }, change: (given) => { given.consent_records = [old, expired]; given.policy_settings = [] } })
    const { statusCode } = await call('POST', `/v1/consents/${old.id}/supersede`, {
      scopeStructured: { ...old.scope_structured, mediaKinds: ['video'] }, signedAt: '2026-06-01', signerRole: 'guardian', guardianConfirmed: true,
    })
    expect([statusCode, tables.card_photos!.length]).toEqual([201, 1])
  })

  it('deletes them when a new paper form without photos is registered', async () => {
    const old = consent(MIA)
    const { call, tables } = await startCards({ app: { roleProvider: organizationManagerRoleProvider }, change: (given) => { given.consent_records = [old]; given.policy_settings = [] } })
    const body = new FormData()
    const fields = { organizationId: old.organization_id, directoryPersonId: MIA, scopeStructured: JSON.stringify({ ...old.scope_structured, mediaKinds: ['video'] }), signedAt: '2026-06-01', signerRole: 'guardian', guardianConfirmed: 'true' }
    for (const [name, value] of Object.entries(fields)) body.append(name, value)
    const { statusCode } = await call('POST', '/v1/consents', body)
    expect([statusCode, tables.card_photos!.length]).toEqual([201, 1])
  })

  it('names cards and photos in the export for the person', async () => {
    const { call, files } = await startCards({ app: { roleProvider: organizationManagerRoleProvider }, change: (given) => { given.face_regions = [] } })
    expect((await call('GET', `/v1/data-subjects/${MIA}/export`)).statusCode).toBe(200)
    const bundle = JSON.parse([...files].find(([path]) => path.includes('/exports/'))![1].toString())
    expect(bundle.cards).toHaveLength(2)
    expect(bundle.cards[0]).toMatchObject({ type: 'player', draft: { name: 'Mia Entwurf' }, versions: [{ number: 1 }, { number: 2 }] })
    expect(bundle.cardPhotos).toMatchObject([{ width: 800, height: 1000, hasCutout: true }])
  })

  it('deletes the photos before the person is erased', async () => {
    const { call, files } = await startCards({ app: { roleProvider: organizationManagerRoleProvider } })
    const { statusCode, body } = await call('POST', `/v1/data-subjects/${MIA}/erase`)
    expect(statusCode).toBe(200)
    expect(body.erased).toContain('Sammelkarten und Kartenfotos')
    expect([...files.keys()].some((path) => path.includes(MIA_PHOTO))).toBe(false)
  })
})
