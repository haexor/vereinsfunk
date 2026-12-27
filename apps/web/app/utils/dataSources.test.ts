import type { IntegrationSource, IntegrationSyncConflict, IntegrationSyncRun } from '@vereinsfunk/contracts'
import { describe, expect, it } from 'vitest'
import { createSourceBody, hasChanges, needsKind, ownerOptions, questionText, runSummary, sourceLine, sourceState, syncDomains, workerOutcome } from './dataSources'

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

describe('ein erneuter Abruf ohne Neuigkeiten', () => {
  const unchanged = { createdCount: 0, updatedCount: 0, retiredCount: 0, skippedCount: 30, conflictCount: 0 } as IntegrationSyncRun

  it('zaehlt unveraenderte Eintraege nicht als Aenderung', () => {
    expect(runSummary(unchanged)).toEqual([])
    expect(hasChanges(unchanged)).toBe(false)
    expect(hasChanges({ ...unchanged, retiredCount: 1 })).toBe(true)
  })

  it('bietet nichts zum Uebernehmen an, wenn nur Fragen offen sind', () => {
    expect(hasChanges({ ...unchanged, conflictCount: 2 })).toBe(false)
  })
})

describe('questionText', () => {
  const question = (values: Partial<IntegrationSyncConflict>) => questionText({ kind: 'ambiguous_match', label: 'Max Muster', field: 'identity', currentValue: null, incomingValue: null, ...values } as IntegrationSyncConflict)

  it('zeigt weder interne Feldnamen noch leere Werte', () => {
    expect(question({})).toBe('Zu „Max Muster“ passen mehrere Einträge.')
    expect(question({ kind: 'unknown_structure', field: 'structure' })).toBe('„Max Muster“ nennt eine Abteilung oder Mannschaft, die es hier nicht gibt.')
    expect(question({ kind: 'invalid_record', field: 'record', incomingValue: 'Invalid input: expected string' })).toBe('„Max Muster“ konnte nicht gelesen werden.')
  })

  it('sagt, wenn die Quelle etwas doppelt enthaelt', () => {
    expect(question({ incomingValue: 'duplicate_external_id' })).toBe('„Max Muster“ steht in der Quelle mehrfach.')
  })

  it('nennt das Feld in Alltagssprache und die deutschen Gruende der Mannschaften', () => {
    expect(question({ kind: 'invalid_record', field: 'kickoffAt', incomingValue: '32.13.' })).toBe('„Max Muster“ konnte nicht gelesen werden. Prüft die Angabe „Anstoß“.')
    expect(question({ kind: 'invalid_record', field: 'name', incomingValue: 'Name kollidiert mit einer bestehenden Mannschaft' })).toBe('„Max Muster“: Name kollidiert mit einer bestehenden Mannschaft.')
  })

  it('stellt zwei Werte nur gegenueber, wenn es beide gibt', () => {
    expect(question({ kind: 'value_conflict', currentValue: 'a', incomingValue: 'b' })).toBe('„Max Muster“: in Vereinsfunk „a“, in der Quelle „b“.')
  })
})

describe('syncDomains', () => {
  it('bietet bei einem Kalender-Link nur Spiele und Termine an', () => {
    expect(syncDomains(source({ enabledDomains: ['people', 'events'] }))).toEqual(['events'])
    expect(syncDomains(source({ enabledDomains: ['fixtures', 'events'] }))).toEqual(['fixtures', 'events'])
    expect(syncDomains(source({ transport: 'file', enabledDomains: ['people'] }))).toEqual(['people'])
  })
})

describe('workerOutcome', () => {
  it('meldet einen fehlgeschlagenen Lauf als Fehler statt als Start', () => {
    expect(workerOutcome('failed')).toEqual({ message: '', error: 'Der Abruf ist fehlgeschlagen.' })
    expect(workerOutcome('aborted_loss_threshold').error).toContain('zu viel')
    expect(workerOutcome('succeeded')).toEqual({ message: 'Abgerufen.', error: '' })
    expect(workerOutcome('running').message).toContain('läuft noch')
  })
})
