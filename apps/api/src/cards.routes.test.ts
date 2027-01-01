import { describe, expect, it } from 'vitest'
import { MIA, MIA_CARD, MIA_PHOTO, NOAH, NOAH_CARD, OLE, OLE_PHOTO, OTHER_TEAM_ID, VERSION_1, VERSION_2, consent, content, startCards, withPhoto } from './__fixtures__/cards.js'
import { TEAM_ID, moduleStatusProviderWith } from './testSupport.js'

// specs/012-card-creator, contracts/api.md.
const overview = `/v1/teams/${TEAM_ID}/cards`
const draftUrl = (personId = MIA, type = 'player', teamId = TEAM_ID) => `/v1/teams/${teamId}/cards/${personId}/${type}`
const save = (over: Record<string, unknown> = {}) => ({ content: content(), expectedRevision: 4, ...over })

describe('GET /v1/teams/:teamId/cards', () => {
  it('gives a player the newest saved version only, without drafts or the reason for a missing photo', async () => {
    const { call } = await startCards({ roles: ['player'], change: (tables) => { tables.consent_records = [] } })
    const { statusCode, body } = await call('GET', overview)
    expect(statusCode).toBe(200)
    expect(body.canManage).toBe(false)
    expect(body.people).toHaveLength(1)
    expect(body.people[0]).toMatchObject({ personId: MIA, photoAllowed: null, photos: [] })
    expect(body.people[0].cards).toEqual([{
      id: MIA_CARD, personId: MIA, type: 'player', draft: null,
      versions: [expect.objectContaining({ id: VERSION_2, number: 2, photoUrl: null, photoBlocked: false })],
    }])
    // Ein Verweis ohne Bild verriete, dass die Einwilligung fehlt.
    expect(body.people[0].cards[0].versions[0].content.photo).toBeNull()
  })

  it('gives a coach everyone in the team who has not left, with drafts and photos', async () => {
    const { call } = await startCards()
    const { body } = await call('GET', overview)
    expect(body.canManage).toBe(true)
    expect(body.people.map((person: { personId: string }) => person.personId)).toEqual([MIA])
    const [mia] = body.people
    expect(mia).toMatchObject({ photoAllowed: true, photos: [{ id: MIA_PHOTO, url: expect.stringContaining(MIA_PHOTO) }] })
    expect(mia.cards).toHaveLength(2)
    expect(mia.cards[0]).toMatchObject({ draft: { revision: 4, content: { name: 'Mia Entwurf' }, photoUrl: `https://storage.example/card-photos/${MIA_PHOTO}.webp?token=t` }, versions: [{ number: 2, photoUrl: `https://storage.example/card-photos/${MIA_PHOTO}-cutout.webp?token=t` }] })
  })

  it.each([
    ['missing', []],
    ['revoked', [consent(MIA, { revoked_at: '2026-12-01T00:00:00Z' })]],
    ['for videos only', [consent(MIA, { scope_structured: { purposes: ['social_media'], platforms: null, mediaKinds: ['video'], contexts: null, namingAllowed: true, departmentIds: null } })]],
    ['for another department', [consent(MIA, { scope_structured: { purposes: ['website'], platforms: null, mediaKinds: ['photo'], contexts: null, namingAllowed: true, departmentIds: [OLE] } })]],
    ['signed by the child', [consent(MIA, { signer_role: 'self' })]],
  ])('hides the photo everywhere when the consent is %s', async (_case, records) => {
    const { call } = await startCards({ change: (tables) => { tables.consent_records = records } })
    const [mia] = (await call('GET', overview)).body.people
    expect(mia).toMatchObject({ photoAllowed: false, photos: [] })
    expect(mia.cards[0]).toMatchObject({ draft: { photoUrl: null, photoBlocked: true }, versions: [{ photoUrl: null, photoBlocked: true }] })
  })

  it('shows a card without its photo once the photo is deleted', async () => {
    const { call } = await startCards({ change: (tables) => { tables.card_photos = [] } })
    const [mia] = (await call('GET', overview)).body.people
    expect(mia.cards[0]).toMatchObject({ draft: { content: { photo: null }, photoUrl: null, photoBlocked: false }, versions: [{ content: { photo: null } }] })
  })

  it('does not tell outsiders that the team exists', async () => {
    const { call } = await startCards()
    const foreign = await call('GET', `/v1/teams/${OTHER_TEAM_ID}/cards`)
    const unknown = await call('GET', `/v1/teams/${MIA}/cards`)
    expect([foreign.statusCode, foreign.body.error]).toEqual([404, 'not_found'])
    expect([unknown.statusCode, unknown.body.error]).toEqual([404, 'not_found'])
  })

  it('refuses while the module is switched off', async () => {
    const { call } = await startCards({ app: { moduleStatusProvider: moduleStatusProviderWith(['playerboard']) } })
    const { statusCode, body } = await call('GET', overview)
    expect([statusCode, body.error, body.module]).toEqual([403, 'module_disabled', 'card_creator'])
  })
})

describe('PUT /v1/teams/:teamId/cards/:personId/:type', () => {
  it('saves the draft and counts up its revision', async () => {
    const { call, tables } = await startCards()
    const { statusCode, body } = await call('PUT', draftUrl(), save({ content: content({ name: 'Mia K.' }) }))
    expect(statusCode).toBe(200)
    expect(body).toMatchObject({ cardId: MIA_CARD, revision: 5 })
    expect(tables.player_cards![0]).toMatchObject({ draft: { name: 'Mia K.' }, draft_revision: 5 })
  })

  it('answers a repeated save whose first answer got lost', async () => {
    const { call, tables } = await startCards()
    const change = save({ content: content({ name: 'Mia K.' }) })
    await call('PUT', draftUrl(), change)
    const repeated = await call('PUT', draftUrl(), change)
    expect([repeated.statusCode, repeated.body.revision]).toEqual([200, 5])
    expect(tables.player_cards![0]).toMatchObject({ draft_revision: 5 })

    const created = save({ content: { name: 'Mia', photo: null, frameId: null, roleTitle: 'Trainerin' }, expectedRevision: null })
    await call('PUT', draftUrl(MIA, 'coach'), created)
    expect((await call('PUT', draftUrl(MIA, 'coach'), created)).body).toMatchObject({ revision: 1 })
  })

  it('reports a conflict when someone else saved the same content', async () => {
    const { call, tables } = await startCards()
    const change = save({ content: content({ name: 'Mia K.' }) })
    await call('PUT', draftUrl(), change)
    tables.player_cards![0]!.updated_by = OLE
    expect((await call('PUT', draftUrl(), change)).statusCode).toBe(409)
  })

  it('creates a card of another type', async () => {
    const { call, tables } = await startCards()
    const { statusCode, body } = await call('PUT', draftUrl(MIA, 'coach'), save({ content: { name: 'Mia', photo: null, frameId: null, roleTitle: 'Trainerin' }, expectedRevision: null }))
    expect([statusCode, body.revision]).toEqual([201, 1])
    expect(tables.player_cards!.at(-1)).toMatchObject({ team_id: TEAM_ID, directory_person_id: MIA, card_type: 'coach' })
  })

  it.each([['an outdated revision', 3], ['creating a card that exists', null]])('reports a conflict for %s and keeps the draft', async (_case, expectedRevision) => {
    const { call, tables } = await startCards()
    const { statusCode, body } = await call('PUT', draftUrl(), save({ expectedRevision }))
    expect([statusCode, body.error]).toEqual([409, 'draft_conflict'])
    expect(tables.player_cards![0]).toMatchObject({ draft: { name: 'Mia Entwurf' }, draft_revision: 4 })
  })

  it.each([
    ['who left', NOAH, 409, 'person_left'],
    ['of another team', OLE, 409, 'person_not_in_team'],
  ])('refuses a person %s', async (_case, personId, status, error) => {
    const { call } = await startCards()
    const { statusCode, body } = await call('PUT', draftUrl(personId), save())
    expect([statusCode, body.error]).toEqual([status, error])
  })

  it.each([
    ['the photo of someone else', withPhoto(OLE_PHOTO), 422, 'photo_not_found'],
    ['an unknown frame', content({ frameId: OLE }), 422, 'frame_not_found'],
    ['values outside 1 to 99', content({ attributes: [100, 1, 1, 1, 1, 1] }), 400, 'invalid_request'],
    ['fields of another card type', content({ roleTitle: 'Trainer' }), 400, 'invalid_request'],
  ])('refuses %s', async (_case, value, status, error) => {
    const { call } = await startCards()
    const { statusCode, body } = await call('PUT', draftUrl(), save({ content: value }))
    expect([statusCode, body.error]).toEqual([status, error])
  })

  it('refuses a player and hides the team from outsiders', async () => {
    expect((await (await startCards({ roles: ['player'] })).call('PUT', draftUrl(), save())).statusCode).toBe(403)
    expect((await (await startCards()).call('PUT', draftUrl(OLE, 'player', OTHER_TEAM_ID), save())).statusCode).toBe(404)
  })

  it('audits an import only', async () => {
    const { call, audit } = await startCards()
    await call('PUT', draftUrl(), save())
    expect(audit()).toEqual([])
    await call('PUT', draftUrl(), save({ expectedRevision: 5, source: 'studio_import' }))
    expect(audit()).toEqual(['card.imported'])
  })
})

describe('GET /v1/cards/:cardId', () => {
  it('gives a coach the draft and every version, newest first', async () => {
    const { call } = await startCards()
    const { body } = await call('GET', `/v1/cards/${MIA_CARD}`)
    expect(body.draft.revision).toBe(4)
    expect(body.versions.map((entry: { number: number }) => entry.number)).toEqual([2, 1])
  })

  it('gives a player the newest version only', async () => {
    const { call } = await startCards({ roles: ['player'] })
    const { body } = await call('GET', `/v1/cards/${MIA_CARD}`)
    expect(body.draft).toBeNull()
    expect(body.versions.map((entry: { number: number }) => entry.number)).toEqual([2])
  })

  it.each([
    ['someone who left', NOAH_CARD, undefined],
    ['a card never saved', MIA_CARD, 'unsaved'],
    ['another team', MIA_CARD, 'moved'],
  ])('hides the card of %s from a player', async (_case, cardId, change) => {
    const { call } = await startCards({ roles: ['player'], change: (tables) => {
      if (change === 'unsaved') tables.player_card_versions = []
      if (change === 'moved') tables.player_cards![0]!.team_id = OTHER_TEAM_ID
    } })
    expect((await call('GET', `/v1/cards/${cardId}`)).statusCode).toBe(404)
  })
})

describe('card versions', () => {
  const versions = `/v1/cards/${MIA_CARD}/versions`

  it('saves the draft as the next version and audits it', async () => {
    const { call, tables, audit } = await startCards()
    const { statusCode, body } = await call('POST', versions, { expectedRevision: 4 })
    expect(statusCode).toBe(201)
    expect(body).toMatchObject({ number: 3, content: { name: 'Mia Entwurf' } })
    expect(tables.player_card_versions).toHaveLength(4)
    expect(audit()).toEqual(['card.version_saved'])
  })

  it('refuses a draft the coach has not seen, and a person who left', async () => {
    const { call, tables } = await startCards()
    expect((await call('POST', versions, { expectedRevision: 3 })).body.error).toBe('draft_conflict')
    expect((await call('POST', `/v1/cards/${NOAH_CARD}/versions`, { expectedRevision: 4 })).body.error).toBe('person_left')
    expect(tables.player_card_versions).toHaveLength(3)
  })

  it('deletes a version and audits it', async () => {
    const { call, tables, audit } = await startCards()
    expect((await call('DELETE', `/v1/card-versions/${VERSION_1}`)).statusCode).toBe(204)
    expect(tables.player_card_versions!.map((row) => row.id)).not.toContain(VERSION_1)
    expect(audit()).toEqual(['card.version_deleted'])
  })

  it('refuses a player and hides versions of other teams', async () => {
    const player = await startCards({ roles: ['player'] })
    expect((await player.call('POST', versions, { expectedRevision: 4 })).statusCode).toBe(403)
    expect((await player.call('DELETE', `/v1/card-versions/${VERSION_1}`)).statusCode).toBe(403)
    const coach = await startCards({ change: (tables) => { tables.player_cards![0]!.team_id = OTHER_TEAM_ID } })
    expect((await coach.call('DELETE', `/v1/card-versions/${VERSION_1}`)).statusCode).toBe(404)
    expect((await coach.call('POST', versions, { expectedRevision: 4 })).statusCode).toBe(404)
  })
})
