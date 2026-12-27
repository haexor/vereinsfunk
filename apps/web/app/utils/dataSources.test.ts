import type { IntegrationSource, IntegrationSyncRun } from '@vereinsfunk/contracts'
import { describe, expect, it } from 'vitest'
import { createSourceBody, needsKind, ownerOptions, runSummary, sourceLine, sourceState } from './dataSources'

const source = (values: Partial<IntegrationSource>): IntegrationSource => ({
  id: 's1', organizationId: 'o1', transport: 'ical', providerKey: 'ical', displayName: 'Spielplan', enabledDomains: ['fixtures'],
  departmentId: null, endpointUrl: null, fieldMapping: {}, syncCron: null, lossThresholdPercent: 30, enabled: true,
  lastSyncAt: null, lastSyncStatus: null, createdAt: '2026-12-01T10:00:00Z', ...values,
}) as IntegrationSource

const organization = {
  organizationName: 'SV Nord',
  departments: [{ id: 'd1', name: 'Fußball' }, { id: 'd2', name: 'Handball' }],
}

describe('createSourceBody', () => {
  it('erlaubt einem Kalender-Link das, was er liefern soll, nicht Personen', () => {
    expect(createSourceBody({ kind: 'fixtures', departmentId: 'd1', ownerName: 'Fußball', link: ' https://a.example/k.ics ', mapping: [] })).toEqual({
      transport: 'ical', providerKey: 'ical', displayName: 'Spielplan Fußball', enabledDomains: ['fixtures'],
      departmentId: 'd1', endpointUrl: 'https://a.example/k.ics',
    })
  })

  it('schickt fuer Mitglieder eine Datei mit den zugeordneten Spalten, vereinsweit ohne Abteilung', () => {
    expect(createSourceBody({ kind: 'people', departmentId: '', ownerName: 'SV Nord', link: '', mapping: [{ column: ' Vorname ', field: 'firstName' }, { column: '', field: 'lastName' }] })).toEqual({
      transport: 'file', providerKey: 'csv', displayName: 'Mitglieder SV Nord', enabledDomains: ['people'], fieldMapping: { Vorname: 'firstName' },
    })
  })
})

describe('ownerOptions', () => {
  const allow = (granted: string[]) => (permission: string, departmentId?: string) => granted.includes(`${permission}:${departmentId ?? 'club'}`)

  it('bietet fuer den Spielplan nur Abteilungen an, in denen Quelle und Spiele erlaubt sind', () => {
    const can = allow(['integration.manage:d1', 'fixture.manage:d1', 'integration.manage:d2', 'integration.manage:club', 'fixture.manage:club'])
    expect(ownerOptions('fixtures', organization, can)).toEqual([{ value: 'd1', label: 'Fußball' }])
  })

  it('bietet fuer Mitglieder auch den ganzen Verein an', () => {
    expect(ownerOptions('people', organization, allow(['integration.manage:club']))).toEqual([{ value: '', label: 'SV Nord' }])
  })
})

describe('needsKind', () => {
  it('fragt bei einem Kalender-Link, der nur Personen erlaubt', () => {
    expect(needsKind(source({ enabledDomains: ['people'] }))).toBe(true)
    expect(needsKind(source({ enabledDomains: ['events'] }))).toBe(false)
    expect(needsKind(source({ transport: 'file', enabledDomains: ['people'] }))).toBe(false)
  })
})

describe('Anzeige einer Quelle', () => {
  it('nennt Weg und letzten Abruf', () => {
    expect(sourceLine(source({}), 'Europe/Berlin')).toBe('Kalender-Link · noch nie abgerufen')
    expect(sourceLine(source({ transport: 'file', lastSyncAt: '2027-03-08T10:00:00Z' }), 'Europe/Berlin')).toBe('Datei · abgerufen am 8. März')
  })

  it('nennt nur, was Aufmerksamkeit braucht', () => {
    expect(sourceState(source({}), 0)).toBe('')
    expect(sourceState(source({}), 1)).toBe('Eine Frage offen')
    expect(sourceState(source({}), 3)).toBe('3 Fragen offen')
    expect(sourceState(source({ lastSyncStatus: 'failed' }), 0)).toBe('Letzter Abruf fehlgeschlagen')
    expect(sourceState(source({ enabled: false }), 2)).toBe('Ausgeschaltet')
  })

  it('fasst einen Lauf in Saetzen zusammen und sagt, wenn nichts zu tun ist', () => {
    const run = { createdCount: 2, updatedCount: 1, retiredCount: 0, skippedCount: 0, conflictCount: 0 } as IntegrationSyncRun
    expect(runSummary(run)).toEqual(['2 neu', '1 geändert'])
    expect(runSummary({ ...run, createdCount: 0, updatedCount: 0 })).toEqual([])
  })
})
