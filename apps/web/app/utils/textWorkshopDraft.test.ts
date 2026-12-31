import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiRequestError } from './apiClient'
import { hasUnsavedDraft, markDraftSynced, opensItself, resolveStoredDraft, splitObservations, storedDraftText, textDraftKey } from './textWorkshopDraft'

const DRAFT_ID = '10000000-1000-4000-8000-000000000001'
const payload = { communicationGoal: 'inform', factsText: '', observation: 'lokal', selectedProfile: 'lebendig_sportlich', selectedPlatforms: ['instagram'], maxCharactersOverride: '' }
const serverPayload = { ...payload, communicationGoal: 'inform' as const, selectedPlatforms: ['instagram' as const], temperature: 0.6 as const, observation: 'server' }
const serverRow = async () => ({ id: DRAFT_ID, payload: serverPayload })

describe('resolveStoredDraft', () => {
  it('nimmt bei gesichertem Stand die Serverfassung unter derselben ID', async () => {
    const draft = await resolveStoredDraft(JSON.stringify({ ...payload, serverDraftId: DRAFT_ID, synced: true }), serverRow)

    expect(draft).toEqual({ serverDraftId: DRAFT_ID, synced: true, payload: serverPayload })
  })

  it('verwirft den lokalen Stand, wenn der Entwurf in der Beitragsliste geloescht wurde', async () => {
    const draft = await resolveStoredDraft(JSON.stringify({ ...payload, serverDraftId: DRAFT_ID, synced: true }), async () => { throw new ApiRequestError('draft_not_found', 404) })

    expect(draft).toBeNull()
  })

  it('behaelt den lokalen Stand samt ID, wenn der Server nicht erreichbar ist', async () => {
    const draft = await resolveStoredDraft(JSON.stringify({ ...payload, serverDraftId: DRAFT_ID, synced: true }), async () => { throw new ApiRequestError('api_request_failed') })

    expect(draft).toMatchObject({ serverDraftId: DRAFT_ID, synced: true, payload: { observation: 'lokal' } })
  })

  it('gibt noch nicht gesicherten Eingaben den Vorrang vor der Serverfassung', async () => {
    const load = vi.fn(serverRow)
    const draft = await resolveStoredDraft(JSON.stringify({ ...payload, serverDraftId: DRAFT_ID, synced: false }), load)

    expect(load).not.toHaveBeenCalled()
    expect(draft).toMatchObject({ serverDraftId: DRAFT_ID, synced: false, payload: { observation: 'lokal' } })
  })

  it('liest Staende frueherer Versionen ohne ID und mit contentText', async () => {
    const draft = await resolveStoredDraft(JSON.stringify({ communicationGoal: 'inform', contentText: 'alt', selectedProfile: 'x' }), serverRow)

    expect(draft).toMatchObject({ serverDraftId: null, synced: false, payload: { observation: 'alt', selectedPlatforms: [], maxCharactersOverride: '' } })
  })
})

describe('textDraftKey', () => {
  it('trennt Entwuerfe nach Person, Verein, Abteilung und Mannschaft', () => {
    const key = (departmentId: string | null, teamId: string | null) => textDraftKey('p', { organizationId: 'v', departmentId, teamId })
    expect([key(null, null), key('a', null), key('a', 'm')]).toEqual(['vf:text-draft:p:v:org', 'vf:text-draft:p:v:a', 'vf:text-draft:p:v:a:m'])
  })
})

describe('storedDraftText', () => {
  it('nennt den angefangenen Text, auch aus frueheren Versionen', () => {
    expect(storedDraftText(JSON.stringify({ ...payload, observation: '  Heute war Training  ' }))).toBe('Heute war Training')
    expect(storedDraftText(JSON.stringify({ communicationGoal: 'inform', contentText: 'alt', selectedProfile: 'x' }))).toBe('alt')
  })

  it('bietet nichts an, wenn nichts geschrieben oder der Stand unlesbar ist', () => {
    expect([null, '{', JSON.stringify({ ...payload, observation: ' ' })].map(storedDraftText)).toEqual(['', '', ''])
  })
})

describe('splitObservations', () => {
  it('teilt langen Rohtext an Wortgrenzen in Stuecke von hoechstens 500 Zeichen', () => {
    const text = Array.from({ length: 200 }, (_, index) => `Wort${index}`).join(' ')
    const parts = splitObservations(text)

    expect(parts.every((part) => part.length <= 500)).toBe(true)
    expect(parts.join(' ')).toBe(text)
    expect(splitObservations('')).toEqual([])
  })
})

describe('opensItself', () => {
  const own = ['angefragt']

  it('opens the suggestion that was requested here', () => {
    expect(opensItself({ id: 'angefragt', status: 'ready' }, own)).toBe(true)
    expect(opensItself({ id: 'angefragt', status: 'pending' }, own)).toBe(false)
  })

  it('opens the post when the same input already led to one', () => {
    expect(opensItself({ id: 'frueher', status: 'accepted' }, own)).toBe(true)
  })

  // Dieselben Angaben fuehren zur selben Sitzung; deren neueste Runde kann eine nie uebernommene Ueberarbeitung sein.
  it('leaves a rewrite nobody accepted for a click, because it would replace the text of the post', () => {
    expect(opensItself({ id: 'ueberarbeitung', status: 'ready' }, own)).toBe(false)
  })

  it('opens nothing when nothing was requested here', () => {
    expect(opensItself({ id: 'angefragt', status: 'accepted' }, [])).toBe(false)
    expect(opensItself(null, own)).toBe(false)
  })
})

describe('markDraftSynced', () => {
  afterEach(() => vi.unstubAllGlobals())

  it.each([
    ['the saved state', 'lokal', true],
    ['not a state changed since', 'weitergeschrieben', false],
  ])('marks %s', (_name, observation, synced) => {
    const values = new Map([['key', JSON.stringify({ ...payload, observation, serverDraftId: DRAFT_ID, synced: false })]])
    vi.stubGlobal('localStorage', { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value) })
    markDraftSynced('key', DRAFT_ID, payload)
    markDraftSynced('geloescht', DRAFT_ID, payload)
    expect(JSON.parse(values.get('key')!).synced).toBe(synced)
    expect([...values.keys()]).toEqual(['key'])
  })
})

describe('hasUnsavedDraft', () => {
  afterEach(() => vi.unstubAllGlobals())
  const stored = (entries: Record<string, unknown>) => vi.stubGlobal('localStorage', {
    length: Object.keys(entries).length,
    key: (index: number) => Object.keys(entries)[index] ?? null,
    getItem: (key: string) => JSON.stringify(entries[key]),
  })

  it.each([
    ['text the server never received', { 'vf:text-draft:p:v:a': { ...payload, synced: true }, 'vf:text-draft:p:v:org': { ...payload, synced: false } }, true],
    ['only saved text', { 'vf:text-draft:p:v:org': { ...payload, synced: true } }, false],
    ['an untouched form', { 'vf:text-draft:p:v:org': { ...payload, observation: ' ', synced: false } }, false],
    ['entries of other features', { andere: { ...payload, synced: false } }, false],
  ])('%s', (_name, entries, expected) => {
    stored(entries)
    expect(hasUnsavedDraft()).toBe(expected)
  })

  it('does not stop the sign-out when the storage is blocked', () => {
    vi.stubGlobal('localStorage', { get length() { throw new Error('blocked') } })
    expect(hasUnsavedDraft()).toBe(false)
  })
})
