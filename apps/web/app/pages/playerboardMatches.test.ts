import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8').replace(/\s+/g, ' ')

// Plan 063, Paket 3. Ohne Seiten-Mount nur im Quelltext festzuhalten.
describe('Alle Spiele', () => {
  const list = () => read('./playerboard/spiele/index.vue')

  it('listet jedes Spiel mit Ergebnis als Verweis auf seine Seite', () => {
    expect(list()).toContain('v-for="match in matches"')
    expect(list()).toContain(':to="matchLink(match.fixtureId)"')
    expect(list()).toContain('scoreToneClass(match)')
    expect(list()).not.toContain('PlayerboardMatchPicker')
    expect(list()).not.toContain('PlayerboardVeoMatchCard')
    // Spielerwerte stehen in der Saison-Auswertung, nicht ein zweites Mal hier.
    expect(list()).not.toContain('PlayerboardVeoSeason')
  })

  it('sagt Trainern, wenn Nummern offen sind, und fuehrt zur Zuordnung', () => {
    expect(list()).toContain('v-if="canManage && open.count"')
    expect(list()).toContain("`${matchLink(open.fixtureId!)}&ansicht=spieler`")
  })
})

describe('Seite eines Spiels', () => {
  const match = () => read('./playerboard/spiele/[fixtureId].vue')

  it('ordnet Rueckennummern unter "Spieler" zu und oeffnet diesen Reiter aus der Adresse', () => {
    expect(match()).toContain('<PlayerboardVeoAssignments')
    expect(match()).toContain("route.query.ansicht === 'spieler' ? 'players' : 'team'")
  })

  it('behaelt nach einer Zuordnung Seite und Auswahl stehen', () => {
    expect(match()).toContain('await Promise.all([load(true), loadMatchOptions(true)])')
    expect(match()).toContain('if (!keep) analysis.value = null')
    expect(match()).toContain('if (!keep) matches.value = []')
    expect(match()).toContain('watch([teamId, fixtureId], () => { selectedKey.value = null; playerPeriod.value = null })')
  })
})

describe('Saison-Auswertung', () => {
  it('zeigt den Filter als eine Zeile und oeffnet ihn auf Wunsch', () => {
    const filters = read('../components/PlayerboardVeoFilters.vue')
    expect(filters).toContain('const open = ref(false)')
    expect(filters).toContain(':aria-expanded="open"')
    expect(filters).toContain('<slot />')
    expect(read('./playerboard/analytics.vue')).toContain('title="Saison-Auswertung"')
  })
})
