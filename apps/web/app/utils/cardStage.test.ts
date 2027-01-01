import { describe, expect, it, vi } from 'vitest'
import { deviceTilt, drawOrReport, latestOnly, nextView, sizedSvg } from './cardStage'

const view = (name: string, state: { visible?: boolean; pointer?: [number, number] | null } = {}) => ({ name, visible: true, pointer: null, ...state })

describe('Karten zeichnen', () => {
  it('bewegt die beruehrte Karte fluessig und die uebrigen reihum', () => {
    const views = [view('a'), view('b'), view('c')]
    expect([0, 1, 2, 3].map((turn) => nextView(views, turn)?.name)).toEqual(['a', 'b', 'c', 'a'])
    expect(nextView([...views, view('d', { pointer: [0, 0] })], 1)?.name).toBe('d')
  })

  it('laesst Karten ausserhalb des Bildschirms aus', () => {
    const views = [view('a', { visible: false }), view('b')]
    expect(nextView(views, 0)?.name).toBe('b')
    expect(nextView([view('a', { visible: false })], 0)).toBeUndefined()
  })

  it('kippt mit dem Handy, gerade bei normaler Haltung', () => {
    expect(deviceTilt({ gamma: 0, beta: 45 })).toEqual([0, 0])
    expect(deviceTilt({ gamma: 15, beta: 90 })).toEqual([0.5, 1])
    expect(deviceTilt({ gamma: null, beta: null })).toBeNull()
  })
})

describe('eine Karte laesst sich nicht zeichnen', () => {
  it('meldet den Fehler und nimmt nur diese Karte heraus', () => {
    const dispose = vi.fn()
    const onError = vi.fn()
    const broken = { card: { dispose }, onError }
    drawOrReport(broken, () => { throw new Error('card_shader_failed') })
    expect(onError).toHaveBeenCalledExactlyOnceWith(new Error('card_shader_failed'))
    expect([broken.card, dispose.mock.calls.length]).toEqual([null, 1])
  })
})

describe('viele Aenderungen hintereinander', () => {
  it('zeichnet nur die letzte, auch wenn die vorige scheitert', async () => {
    const drawn: string[] = []
    const show = latestOnly<string>(async (look) => { await Promise.resolve(); if (look === 'kaputt') throw new Error(look); drawn.push(look) })
    await Promise.all([show('a'), show('b'), show('c')])
    expect(drawn).toEqual(['a', 'c'])
    await Promise.all([show('kaputt'), show('gut')])
    expect(drawn).toEqual(['a', 'c', 'gut'])
    await expect(show('kaputt')).rejects.toThrow('kaputt')
  })
})

describe('Wappen als SVG', () => {
  const size = (svg: string) => svg.match(/<svg[^>]*>/)![0]

  it('bekommt ohne eigene Groesse eine aus der viewBox', () => {
    expect(size(sizedSvg('<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 50 100"><rect width="5"/></svg>'))).toContain('width="256" height="512"')
  })

  it('ersetzt Angaben in Prozent', () => {
    const svg = size(sizedSvg('<svg width="100%" height="100%" viewBox="0,0,10,10"></svg>'))
    expect(svg).toContain('width="512" height="512"')
    expect(svg).not.toContain('%')
  })

  it('bleibt ohne viewBox, wie es ist', () => {
    const svg = '<svg width="40" height="40"></svg>'
    expect(sizedSvg(svg)).toBe(svg)
  })
})
