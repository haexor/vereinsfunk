import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiRequestError } from './apiClient'
import { createCardDraftSaver, type DraftState } from './cardDraftSaver'

const saved = (revision: number) => ({ cardId: 'karte', revision, updatedAt: '2027-01-01T10:00:00Z' })

describe('Entwurf speichern', () => {
  const save = vi.fn<(content: string, expectedRevision: number | null) => Promise<ReturnType<typeof saved>>>()
  let states: DraftState[]
  const create = (revision: number | null = 1) => createCardDraftSaver<string>({ revision, save, onState: (state) => states.push(state) })

  beforeEach(() => {
    vi.useFakeTimers()
    states = []
    save.mockReset()
  })
  afterEach(() => vi.useRealTimers())

  it('wartet kurz und speichert nur den letzten Stand', async () => {
    save.mockResolvedValue(saved(2))
    const saver = create()
    saver.change('a')
    saver.change('ab')
    await vi.runAllTimersAsync()
    expect(save.mock.calls).toEqual([['ab', 1]])
    expect(states).toEqual(['pending', 'saving', 'saved'])
  })

  it('speichert Aenderungen waehrend des Speicherns danach, mit der neuen Revision', async () => {
    let finish!: (value: ReturnType<typeof saved>) => void
    save.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve })).mockResolvedValueOnce(saved(3))
    const saver = create()
    saver.change('a')
    await vi.advanceTimersByTimeAsync(2000)
    saver.change('b')
    await vi.advanceTimersByTimeAsync(2000)
    expect(save).toHaveBeenCalledTimes(1)
    finish(saved(2))
    await vi.runAllTimersAsync()
    expect(save.mock.calls).toEqual([['a', 1], ['b', 2]])
    expect(states.at(-1)).toBe('saved')
  })

  it('flush speichert sofort und liefert den gespeicherten Stand', async () => {
    save.mockResolvedValue(saved(1))
    const saver = create(null)
    saver.change('a')
    await expect(saver.flush()).resolves.toEqual({ cardId: 'karte', revision: 1, updatedAt: '2027-01-01T10:00:00Z' })
    await vi.runAllTimersAsync()
    expect(save.mock.calls).toEqual([['a', null]])
  })

  it('flush ohne offene Aenderung fragt nicht noch einmal an', async () => {
    const saver = create()
    await expect(saver.flush()).resolves.toBeNull()
    expect(save).not.toHaveBeenCalled()
  })

  it('haelt bei einem Konflikt an, bis die Person entscheidet', async () => {
    save.mockRejectedValueOnce(new ApiRequestError('draft_conflict', 409)).mockResolvedValueOnce(saved(8))
    const saver = create()
    saver.change('meins')
    await vi.runAllTimersAsync()
    saver.change('meins neu')
    await vi.runAllTimersAsync()
    expect(save).toHaveBeenCalledTimes(1)
    expect(states.at(-1)).toBe('conflict')
    expect(saver.hasUnsaved()).toBe(true)

    await saver.overwrite(7)
    expect(save.mock.calls[1]).toEqual(['meins neu', 7])
    expect(states.at(-1)).toBe('saved')
  })

  it('laesst auch ohne eigene Aenderung entscheiden, wenn die Version auf einen Konflikt stoesst', async () => {
    save.mockResolvedValueOnce(saved(8))
    const saver = create(5)
    saver.conflict('meins')
    await vi.runAllTimersAsync()
    expect([states.at(-1), save.mock.calls.length]).toEqual(['conflict', 0])
    await saver.overwrite(7)
    expect(save.mock.calls).toEqual([['meins', 7]])
    expect(states.at(-1)).toBe('saved')
  })

  it('behaelt nach einem Netzfehler die Eingabe und versucht es erneut', async () => {
    save.mockRejectedValueOnce(new ApiRequestError('api_request_failed')).mockResolvedValueOnce(saved(2))
    const saver = create()
    saver.change('a')
    await vi.advanceTimersByTimeAsync(2000)
    expect(states.at(-1)).toBe('failed')
    expect(saver.hasUnsaved()).toBe(true)
    await vi.advanceTimersByTimeAsync(20_000)
    expect(save.mock.calls).toEqual([['a', 1], ['a', 1]])
    expect(saver.hasUnsaved()).toBe(false)
  })

  it('schickt nach einer verlorenen Antwort erst denselben Stand noch einmal', async () => {
    // Die API kann ihn schon gespeichert haben; ein neuerer Stand mit alter Revision saehe nach einem Konflikt aus.
    save.mockRejectedValueOnce(new ApiRequestError('api_request_failed')).mockResolvedValueOnce(saved(2)).mockResolvedValueOnce(saved(3))
    const saver = create()
    saver.change('a')
    await vi.advanceTimersByTimeAsync(2000)
    saver.change('ab')
    await vi.runAllTimersAsync()
    expect(save.mock.calls).toEqual([['a', 1], ['a', 1], ['ab', 2]])
    expect([states.at(-1), saver.hasUnsaved()]).toEqual(['saved', false])
  })

  it('kommt an einem Stand vorbei, an dem die API immer wieder scheitert', async () => {
    save.mockImplementation(async (content) => { if (content === 'kaputt') throw new ApiRequestError('internal_error', 500); return saved(2) })
    const saver = create()
    saver.change('kaputt')
    await vi.advanceTimersByTimeAsync(2000)
    saver.change('repariert')
    await vi.advanceTimersByTimeAsync(60_000)
    expect(save.mock.calls.map(([content]) => content)).toEqual(['kaputt', 'kaputt', 'repariert'])
    expect([states.at(-1), saver.hasUnsaved()]).toEqual(['saved', false])
  })

  it('behaelt einen vielleicht gespeicherten Stand, solange die API nicht erreichbar ist', async () => {
    save.mockRejectedValueOnce(new ApiRequestError('api_request_failed'))
      .mockRejectedValueOnce(new ApiRequestError('api_request_failed', 503)).mockRejectedValueOnce(new ApiRequestError('api_request_failed', 502))
      .mockRejectedValueOnce(new ApiRequestError('internal_error', 500)).mockResolvedValueOnce(saved(2)).mockResolvedValueOnce(saved(3))
    const saver = create()
    saver.change('a')
    await vi.advanceTimersByTimeAsync(2000)
    saver.change('ab')
    await vi.advanceTimersByTimeAsync(60_000)
    expect(save.mock.calls).toEqual([['a', 1], ['a', 1], ['a', 1], ['a', 1], ['a', 1], ['ab', 2]])
    expect([states.at(-1), saver.hasUnsaved()]).toEqual(['saved', false])
  })

  it('haelt sich nicht an einem verlorenen Stand auf, den die API ablehnt', async () => {
    save.mockRejectedValueOnce(new ApiRequestError('internal_error', 500)).mockRejectedValueOnce(new ApiRequestError('photo_not_found', 422)).mockResolvedValueOnce(saved(2))
    const saver = create()
    saver.change('geloeschtes Foto')
    await vi.advanceTimersByTimeAsync(2000)
    saver.change('anderes Foto')
    await vi.runAllTimersAsync()
    expect(save.mock.calls.at(-1)).toEqual(['anderes Foto', 1])
    expect(states.at(-1)).toBe('saved')
  })

  it('wiederholt eine Ablehnung nicht von selbst', async () => {
    save.mockRejectedValue(new ApiRequestError('person_not_in_team', 409))
    const saver = create()
    saver.change('a')
    await vi.runAllTimersAsync()
    expect(save).toHaveBeenCalledTimes(1)
    expect(states.at(-1)).toBe('failed')
    await expect(saver.flush()).rejects.toMatchObject({ code: 'person_not_in_team' })
  })

  it('speichert nach einer Ablehnung, was inzwischen neu eingegeben wurde', async () => {
    let refuse!: (error: Error) => void
    save.mockImplementationOnce(() => new Promise((_, reject) => { refuse = reject })).mockResolvedValueOnce(saved(2))
    const saver = create()
    saver.change('geloeschtes Foto')
    await vi.advanceTimersByTimeAsync(2000)
    saver.change('anderes Foto')
    refuse(new ApiRequestError('photo_not_found', 422))
    await vi.runAllTimersAsync()
    expect(save.mock.calls[1]).toEqual(['anderes Foto', 1])
    expect(states.at(-1)).toBe('saved')
  })

  it('schickt ungueltige Eingaben nicht ab', async () => {
    const saver = create()
    saver.change('a')
    saver.change(null)
    await vi.runAllTimersAsync()
    expect(save).not.toHaveBeenCalled()
    expect(states.at(-1)).toBe('invalid')
    expect(saver.hasUnsaved()).toBe(true)
  })

  it('verwirft offene Aenderungen auf Wunsch', async () => {
    const saver = create()
    saver.change('a')
    saver.stop()
    await vi.runAllTimersAsync()
    expect(save).not.toHaveBeenCalled()
    expect(saver.hasUnsaved()).toBe(false)
  })
})
