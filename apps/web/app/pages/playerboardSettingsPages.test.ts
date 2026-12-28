import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { visibleAreas } from '../modules/areas'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8').replace(/\s+/g, ' ')

// Plan 063, Paket 4. Ohne Seiten-Mount nur im Quelltext festzuhalten.
describe('PlayerBoard-Einstellungen', () => {
  it.each(['./playerboard/einstellungen.vue', './playerboard/kategorien.vue'])('%s folgt dem Arbeitsbereich', (path) => {
    expect(read(path)).not.toContain('PlayerboardLevelTabs')
    expect(read(path)).toContain('levels.value.at(-1)')
    expect(read(path)).toContain('levelSentence(')
  })

  it('braucht keine eigene Ebenenwahl mehr', () => {
    expect(existsSync(new URL('../components/PlayerboardLevelTabs.vue', import.meta.url))).toBe(false)
  })

  it('sagt statt "geerbt" und "eigener Wert", woher ein Wert kommt', () => {
    const page = read('./playerboard/einstellungen.vue')
    expect(page).not.toMatch(/>\s*(geerbt|eigener Wert|gesperrt)\s*</)
    expect(page).toContain('settingSentence(')
    expect(page).toContain('Anders festlegen')
    expect(read('./playerboard/kategorien.vue')).not.toContain('>Geerbt<')
  })

  it('richtet die oeffentliche Seite erst auf Wunsch ein', () => {
    const page = read('./playerboard/einstellungen.vue')
    // Nur der gespeicherte Stand: "Aus" darf nicht dastehen, solange die Seite noch oeffentlich ist.
    expect(page).toContain('publicPageSentence(entry.own)')
    expect(page).toContain(':aria-expanded="showPublic"')
  })

  it('behaelt das Datumsfeld, waehrend jemand darin tippt', () => {
    // Ein Datumsfeld meldet beim Loeschen eines Teils '' -- das darf den Wert nicht entfernen.
    const page = read('./playerboard/einstellungen.vue')
    expect(page).not.toContain('.value || null')
    expect(page).toContain('@input="setSeason(')
    expect(page).toContain('if (value && draft.value) draft.value.seasonStart = value')
  })

  it('zeigt die Freigaben auch, wenn man sie nicht aendern darf', () => {
    const page = read('./playerboard/einstellungen.vue')
    expect(page).toContain(`<label v-if="scope !== 'team'" :class="checkClass">`)
    expect(page).toContain(':disabled="!canEdit" @change="toggleRelease(row.release')
  })

  it('beginnt mit "Allgemein"', () => {
    const pages = ['kategorien', 'veo', 'einstellungen'].map((page) => ({ label: page, to: `/playerboard/${page}` }))
    expect(visibleAreas(pages)[0]!.menu[0]!.pages.map((page) => page.to)).toEqual([
      '/playerboard/einstellungen', '/playerboard/kategorien', '/playerboard/veo',
    ])
  })
})
