import { describe, expect, it } from 'vitest'
import { brandBody, hasOwnBrand, isRuleLocked, keepEdits, lockedBelow, toggleRule } from './brandPage'

const own = {
  primaryColor: '#111111', accentColor: null, logoAssetId: null, websiteUrl: 'https://a.example',
  displayFontAssetId: null, bodyFontAssetId: null, displayFontKey: null, bodyFontKey: null,
  allowTeamOverrides: true, lockedFields: ['logoAssetId'],
}

describe('Vorgaben fuer Gruppen darunter', () => {
  it('gilt als gesperrt, sobald eines der Felder gesperrt ist', () => {
    expect(isRuleLocked(['accentColor'], 'colors')).toBe(true)
    expect(isRuleLocked(['websiteUrl'], 'logo')).toBe(true)
    expect(isRuleLocked(['accentColor'], 'font')).toBe(false)
  })

  it('sperrt und oeffnet beide Felder gemeinsam und laesst die anderen stehen', () => {
    expect(toggleRule(['logoAssetId'], 'colors')).toEqual(['logoAssetId', 'primaryColor', 'accentColor'])
    expect(toggleRule(['logoAssetId', 'accentColor'], 'colors')).toEqual(['logoAssetId'])
  })
})

describe('lockedBelow', () => {
  const club = { lockedFields: ['logoAssetId'] }
  const department = { lockedFields: ['accentColor'] }

  it('sperrt fuer den Verein nichts, fuer die Abteilung die Vereinssperren', () => {
    expect([...lockedBelow('organization', club, department)]).toEqual([])
    expect([...lockedBelow('department', club, department)]).toEqual(['logoAssetId'])
  })

  it('sperrt fuer die Mannschaft auch die Sperren der Abteilung', () => {
    expect([...lockedBelow('team', club, department)]).toEqual(['logoAssetId', 'accentColor'])
  })
})

describe('hasOwnBrand', () => {
  it('erkennt eine eigene Marke an einem gesetzten Feld, nicht an Vorgaben', () => {
    expect(hasOwnBrand(own)).toBe(true)
    expect(hasOwnBrand({ ...own, primaryColor: null, websiteUrl: null })).toBe(false)
    expect(hasOwnBrand(null)).toBe(false)
  })
})

describe('brandBody', () => {
  it('laesst gesperrte Felder weg', () => {
    const body = brandBody('department', own, new Set(['primaryColor', 'websiteUrl']))
    expect(body).not.toHaveProperty('primaryColor')
    expect(body).not.toHaveProperty('websiteUrl')
    expect(body).toMatchObject({ accentColor: null, allowTeamOverrides: true, lockedFields: ['logoAssetId'] })
  })

  it('schickt fuer eine Mannschaft weder Adresse noch Vorgaben', () => {
    expect(brandBody('team', own, new Set())).toEqual({
      primaryColor: '#111111', accentColor: null, logoAssetId: null, displayFontAssetId: null, bodyFontAssetId: null,
    })
  })
})

describe('keepEdits', () => {
  it('uebernimmt den neuen Stand und behaelt nur, was geaendert war', () => {
    const saved = { primaryColor: '#000000', logoAssetId: null as string | null, lockedFields: [] as string[] }
    const draft = { ...saved, primaryColor: '#ff0000' }
    const fresh = { ...saved, logoAssetId: 'logo-1' }
    expect(keepEdits(saved, draft, fresh)).toEqual({ primaryColor: '#ff0000', logoAssetId: 'logo-1', lockedFields: [] })
  })

  it('gibt ohne vorherigen Entwurf den neuen Stand zurueck', () => {
    expect(keepEdits(undefined, undefined, { a: 1 })).toEqual({ a: 1 })
  })
})
