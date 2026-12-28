import type { ScopePlayerboardSettings } from '@vereinsfunk/contracts'
import { describe, expect, it } from 'vitest'
import { inheritedSetting, levelSentence, publicPageSentence, restrictionState, settingSentence, settingsPatch, suggestPublicSlug } from './playerboardSettings'

const ID = '10000000-1200-4000-8000-000000000001'

/** Erstellt Mannschaftseinstellungen fuer Tests und ersetzt gezielt eigene, wirksame oder gesperrte Werte. */
function entry(overrides: { own?: Partial<ScopePlayerboardSettings['own']>; effective?: Partial<ScopePlayerboardSettings['effective']>; locked?: Partial<ScopePlayerboardSettings['locked']> } = {}): ScopePlayerboardSettings {
  return {
    scope: 'team', scopeId: ID, name: 'U13', departmentId: ID, canEdit: true, publicPath: null,
    own: {
      seasonStart: null, statsVisibility: null, overridableFields: [], teamCategoriesAllowed: null, publicSharingAllowed: null,
      publicTrainingsEnabled: null, publicPointsEnabled: null, publicVeoStatsEnabled: null, publicPhotosEnabled: null,
      publicPlayerNameFormat: 'initials', publicSlug: null, ...overrides.own,
    },
    effective: { seasonStart: null, statsVisibility: 'team', teamCategoriesAllowed: true, publicSharingAllowed: true, ...overrides.effective },
    locked: { seasonStart: false, statsVisibility: false, ...overrides.locked },
  }
}

describe('restrictionState', () => {
  it('shows an own prohibition as restricted and one from above as locked', () => {
    expect(restrictionState(entry(), 'publicSharingAllowed')).toBe('allowed')
    expect(restrictionState(entry({ own: { publicSharingAllowed: false }, effective: { publicSharingAllowed: false } }), 'publicSharingAllowed')).toBe('restricted')
    expect(restrictionState(entry({ effective: { teamCategoriesAllowed: false } }), 'teamCategoriesAllowed')).toBe('locked')
  })
})

describe('settingsPatch', () => {
  it('sends only changed fields and compares releases as sets', () => {
    const own = entry({ own: { overridableFields: ['season_start', 'stats_visibility'] } }).own
    expect(settingsPatch(own, { ...own, overridableFields: ['stats_visibility', 'season_start'] })).toEqual({})
    expect(settingsPatch(own, { ...own, statsVisibility: 'department', publicSlug: 'u13' })).toEqual({ statsVisibility: 'department', publicSlug: 'u13' })
  })
})

describe('suggestPublicSlug', () => {
  it('turns a team name into a valid address part', () => {
    expect(suggestPublicSlug('U13 Mädchen')).toBe('u13-maedchen')
    expect(suggestPublicSlug('  1. Herren (Kreisliga) ')).toBe('1-herren-kreisliga')
  })
})

describe('inheritedSetting', () => {
  const organization = { ...entry({ own: { seasonStart: '2026-08-01', overridableFields: ['season_start'] } }), scope: 'organization' as const, departmentId: null }
  const department = { ...entry({ own: { seasonStart: '2026-07-01', overridableFields: ['season_start'] } }), scope: 'department' as const, scopeId: ID, departmentId: ID }

  it('sagt, was ohne eigenen Wert gilt und von wem', () => {
    const team = { ...entry({ own: { seasonStart: '2026-09-01' } }), scopeId: '10000000-1200-4000-8000-000000000002' }
    expect(inheritedSetting([organization, department, team], team, 'seasonStart')).toEqual({ value: '2026-07-01', source: 'department', locked: false, lockedBy: null })
  })

  it('erkennt einen verbindlichen Wert', () => {
    const binding = { ...organization, own: { ...organization.own, overridableFields: [] } }
    const team = entry()
    expect(inheritedSetting([binding, team], team, 'seasonStart')).toEqual({ value: '2026-08-01', source: 'organization', locked: true, lockedBy: 'organization' })
  })

  it('erbt auf Vereinsebene nichts', () => {
    expect(inheritedSetting([organization], organization, 'seasonStart')).toEqual({ value: null, source: null, locked: false, lockedBy: null })
  })
})

describe('settingSentence', () => {
  const base = { own: null, inherited: { value: '1. Juli', source: 'department' as const, locked: false, lockedBy: null }, fallback: 'Nicht festgelegt' }

  it('nennt die Herkunft in ganzen Worten', () => {
    expect(settingSentence(base)).toBe('Wie in der Abteilung: 1. Juli')
    expect(settingSentence({ ...base, inherited: { ...base.inherited, source: 'organization' } })).toBe('Wie im Verein: 1. Juli')
    expect(settingSentence({ ...base, inherited: { ...base.inherited, locked: true, source: 'organization', lockedBy: 'organization' } })).toBe('Vom Verein festgelegt: 1. Juli')
    // Der Wert stammt vom Verein, gesperrt hat ihn die Abteilung: nur sie kann ihn freigeben.
    expect(settingSentence({ ...base, inherited: { ...base.inherited, locked: true, source: 'organization', lockedBy: 'department' } })).toBe('Von der Abteilung festgelegt: 1. Juli')
    expect(settingSentence({ ...base, own: '1. August' })).toBe('Hier festgelegt: 1. August')
    expect(settingSentence({ ...base, inherited: { value: null, source: null, locked: false, lockedBy: null } })).toBe('Nicht festgelegt')
  })
})

describe('levelSentence', () => {
  it('sagt, wofuer die Seite gilt und wo man wechselt', () => {
    expect(levelSentence('team', 'U13')).toBe('Gilt für die Mannschaft U13. Für die Abteilung oder den Verein oben umschalten.')
    expect(levelSentence('department', 'Fußball')).toBe('Gilt für die Abteilung Fußball und ihre Mannschaften. Für den Verein oder eine Mannschaft oben umschalten.')
    expect(levelSentence('organization', 'SV Nord')).toBe('Gilt für den ganzen Verein. Für eine Abteilung oder Mannschaft oben umschalten.')
  })
})

describe('publicPageSentence', () => {
  it('zaehlt auf, was ohne Anmeldung zu sehen ist', () => {
    expect(publicPageSentence(entry().own)).toBe('Aus. Ohne Anmeldung sieht niemand etwas.')
    expect(publicPageSentence({ ...entry().own, publicPointsEnabled: true, publicVeoStatsEnabled: true })).toBe('An: Rangliste, Spiele')
  })
})

