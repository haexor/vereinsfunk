import { describe, expect, it, vi } from 'vitest'
import { ApiRequestError } from './apiClient'
import { resolveStoredDraft, splitObservations } from './textWorkshopDraft'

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

describe('splitObservations', () => {
  it('teilt langen Rohtext an Wortgrenzen in Stuecke von hoechstens 500 Zeichen', () => {
    const text = Array.from({ length: 200 }, (_, index) => `Wort${index}`).join(' ')
    const parts = splitObservations(text)

    expect(parts.every((part) => part.length <= 500)).toBe(true)
    expect(parts.join(' ')).toBe(text)
    expect(splitObservations('')).toEqual([])
  })
})
