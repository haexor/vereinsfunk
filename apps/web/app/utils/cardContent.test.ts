import { CardTypeSchema, cardContentSchemaFor, type Card, type CardContent } from '@vereinsfunk/contracts'
import { describe, expect, it } from 'vitest'
import {
  cardErrorMessage, cardFileName, cardProblems, cardTypeLabels, draftNote, movePhoto, startContent, startType, withPosition, withRating, withValue,
} from './cardContent'
import { ApiRequestError } from './apiClient'

const person = { firstName: 'Kim', lastName: 'Beispiel' }
const PHOTO = { photoId: '3f0c2b52-6a5b-4d0e-9a68-0d7f4a4f3c11', useCutout: true, x: 0, y: 0, scale: 1 }
const card = (type: Card['type'], content: CardContent, version?: CardContent): Card => ({
  id: 'k', personId: 'p', type,
  draft: { content, photoUrl: null, photoBlocked: false, revision: 1, updatedAt: '2027-01-01T10:00:00Z' },
  versions: version ? [{ id: 'v', number: 3, content: version, photoUrl: null, photoBlocked: false, createdAt: '2027-01-01T10:00:00Z' }] : [],
})

describe('Inhalt einer Karte', () => {
  it('beginnt jeden Kartentyp mit gueltigen Angaben', () => {
    for (const type of CardTypeSchema.options) {
      expect(cardContentSchemaFor(type).safeParse(startContent(type, person, [])).success, type).toBe(true)
      expect(cardTypeLabels[type]).toBeTruthy()
    }
  })

  it('kuerzt einen sehr langen Namen auf das, was erlaubt ist', () => {
    const content = startContent('player', { firstName: 'Maximiliane-Alexandra', lastName: 'von Hohenbeispiel-Musterfrau' }, [])
    expect(content.name.length).toBeLessThanOrEqual(40)
  })

  it('uebernimmt Werte und Foto der Spielerkarte in eine Anlasskarte', () => {
    const player = { ...startContent('player', person, []), position: 'ST' as const, photo: PHOTO }
    expect(startContent('top_scorer', person, [card('player', player)])).toMatchObject({ position: 'ST', photo: PHOTO, name: 'Kim Beispiel' })
  })

  it('uebernimmt in eine Rollenkarte nur Name und Foto', () => {
    const player = { ...startContent('player', person, []), photo: PHOTO }
    const role = startContent('coach', person, [card('player', player)])
    expect(role).toEqual({ name: 'Kim Beispiel', photo: PHOTO, frameId: null, roleTitle: 'Trainer' })
  })

  it('oeffnet die vorhandene Karte, wenn die Person keine Spielerkarte hat', () => {
    expect(startType([])).toBe('player')
    expect(startType([card('coach', startContent('coach', person, []))])).toBe('coach')
  })

  it('schlaegt den Gesamtwert neu vor, solange er nicht von Hand gesetzt ist', () => {
    const content = startContent('player', person, [])
    const faster = withValue(content, 1, 99)
    expect(faster.attributes?.[1]).toBe(99)
    expect(faster.rating!.value).toBeGreaterThan(content.rating!.value)
    expect(withPosition(faster, 'IV').rating!.value).toBeLessThan(faster.rating!.value)

    const manual = withRating(faster, 88)
    expect(withValue(manual, 1, 5).rating).toEqual({ value: 88, manual: true })
    expect(withRating(manual, null).rating).toEqual(faster.rating)
  })

  it('nennt fehlende und falsche Angaben je Feld', () => {
    const content = startContent('player', person, [])
    expect(cardProblems('player', content)).toEqual({})
    expect(cardProblems('player', withValue({ ...content, name: ' ' }, 2, 120))).toEqual({
      name: 'Bitte trage einen Namen ein.', 'attributes.2': 'Bitte trage eine Zahl von 1 bis 99 ein.',
    })
    expect(cardProblems('coach', { ...startContent('coach', person, []), roleTitle: '', since: 12 })).toEqual({
      roleTitle: 'Bitte trage eine Funktion ein.', since: 'Bitte trage ein Jahr ab 1900 ein.',
    })
  })

  it('laesst das Foto nicht weiter wandern, als die Karte erlaubt', () => {
    expect(movePhoto(PHOTO, 30, -20)).toMatchObject({ x: 30, y: -20 })
    expect(movePhoto(PHOTO, 5000, -5000)).toMatchObject({ x: 1000, y: -1400 })
  })

  it('sagt in der Uebersicht, ob der Entwurf schon als Version gespeichert ist', () => {
    const content = startContent('player', person, [])
    expect(draftNote(card('player', content))).toBe('Entwurf')
    // Die Reihenfolge der Felder aus der Datenbank zaehlt nicht.
    const reordered = Object.fromEntries(Object.entries(content).reverse()) as CardContent
    expect(draftNote(card('player', content, reordered))).toBe('Version 3')
    expect(draftNote(card('player', withPosition(content, 'TW'), content))).toBe('Version 3, seitdem geändert')
  })

  it('macht aus dem Namen einen Dateinamen, der ueberall geht', () => {
    expect(cardFileName('player', 'Łukasz Müßig/Şahin', 'png')).toBe('karte-spieler-lukasz-muessig-sahin.png')
    expect(cardFileName('top_scorer', '王', 'mp4')).toBe('karte-torschuetzenkoenig.mp4')
  })

  it('erklaert Ablehnungen in Klartext', () => {
    expect(cardErrorMessage(new ApiRequestError('consent_missing', 409), 'x')).toContain('Einwilligung')
    expect(cardErrorMessage(new ApiRequestError('unbekannt', 500), 'Das ging nicht.')).toBe('Das ging nicht.')
    expect(cardErrorMessage(new Error('boom'), 'Das ging nicht.')).toBe('Das ging nicht.')
  })
})
