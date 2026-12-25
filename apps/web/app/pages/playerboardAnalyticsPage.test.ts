import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

function read(file: string): string {
  return readFileSync(join(import.meta.dirname, '..', file), 'utf8').replace(/\s+/g, ' ')
}

function between(source: string, start: string, end: string): string {
  const from = source.indexOf(start)
  expect(from).toBeGreaterThan(-1)
  return source.slice(from, source.indexOf(end, from))
}

const page = read('pages/playerboard/analytics.vue')

// Ein Mannschaftswechsel laesst Seite und Vergleich stehen; was zur vorigen Mannschaft gehoert, darf
// danach weder angezeigt noch gespeichert werden.
describe('Veo Analytics beim Mannschaftswechsel', () => {
  it('setzt den Vergleich zurueck, auch wenn die neue Mannschaft keinen gespeichert hat', () => {
    const radar = read('components/PlayerboardVeoRadar.vue')

    expect(radar).toContain('ref<Radar>(props.config ?? defaultSettings())')
    expect(radar).toContain('watch([() => props.teamId, () => props.config], () => { settings.value = props.config ?? defaultSettings() })')
  })

  it('leert die Spielauswahl und verwirft die spaete Antwort der vorigen Mannschaft', () => {
    const teamWatch = between(page, 'watch(teamId, () => { filter.value', 'const optionDate')
    expect(teamWatch).toContain('selectionRuns.begin()')
    expect(teamWatch).toContain('selectionOptions.value = []')

    const load = between(page, 'async function loadSelectionOptions()', "if (filter.value.mode === 'selection')")
    const guard = load.indexOf('if (!isLatest()) return')
    expect(load.indexOf('const isLatest = selectionRuns.begin()')).toBeLessThan(load.indexOf('await loadSeason('))
    expect(guard).toBeGreaterThan(load.indexOf('await loadSeason('))
    expect(guard).toBeLessThan(load.indexOf('selectionOptions.value = '))
    expect(load).toContain('if (isLatest()) errorMessage.value =')
  })

  it('speichert nur Kennzahlen, die zur gewaehlten Mannschaft geladen wurden', () => {
    const load = between(page, 'async function load()', 'await load()')
    expect(load).toContain('const requestedTeamId = teamId.value')
    expect(load.indexOf('viewsTeamId = requestedTeamId')).toBeGreaterThan(load.indexOf('if (!isLatest()) return'))

    const save = between(page, 'async function save(', 'const ownLabel')
    expect(save.indexOf('viewsTeamId !== savedTeamId')).toBeGreaterThan(-1)
    expect(save.indexOf('viewsTeamId !== savedTeamId')).toBeLessThan(save.indexOf('await saveViews(savedTeamId,'))
  })

  it('uebernimmt eine spaete Antwort des Speicherns nicht in die neue Mannschaft', () => {
    const save = between(page, 'async function save(', 'const ownLabel')
    const guards = [...save.matchAll(/if \(teamId\.value !== savedTeamId\) return/g)].map((match) => match.index)

    expect(guards).toHaveLength(2)
    expect(guards[0]).toBeGreaterThan(save.indexOf('await saveViews('))
    expect(guards[0]).toBeLessThan(save.indexOf('views.value = saved'))
    expect(guards[1]).toBeGreaterThan(save.indexOf('catch (error)'))
    expect(guards[1]).toBeLessThan(save.indexOf('playerboardErrorMessage(error'))
  })
})

describe('Veo-Karten im Personenprofil', () => {
  const stats = read('components/PlayerboardPersonVeoStats.vue')

  it('fragt nach dem Tag des ersten Spiels statt nach einer Liste von IDs, die in keine Adresse passt', () => {
    expect(stats).toContain('return first ? { from: localDateKey(new Date(first.kickoffAt), props.timezone) } : {}')
    expect(stats).toContain('await loadSeason(requestedTeamId, filter.value)')
    expect(stats).not.toMatch(/\{ fixtureIds: /)
  })

  it('zeigt nur Schuesse aus den Spielen der Tabelle', () => {
    expect(stats).toContain('seasonMatches.value.filter((match) => fixtureIds.value.includes(match.fixtureId))')
  })
})
