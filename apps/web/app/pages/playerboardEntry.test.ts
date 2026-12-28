import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8').replace(/\s+/g, ' ')

// Plan 063, Paket 2. Ohne Seiten-Mount nur im Quelltext festzuhalten.
describe('Punkte erfassen', () => {
  const entry = () => read('../components/PlayerboardPointEntry.vue')

  it('waehlt oben eine Kategorie und zeigt je Spieler nur diese', () => {
    expect(entry()).toContain('role="radiogroup" aria-label="Kategorie"')
    expect(entry()).toContain('v-for="player in players"')
    expect(entry()).not.toContain('v-for="category in categories" :key="category.id" class="flex items-center')
    expect(entry()).not.toContain('totalOf')
  })

  it('fordert nur Trainer auf, eine Kategorie anzulegen', () => {
    expect(entry()).toContain('<template v-if="canEdit"> Lege unter „Einstellungen“ eine an')
  })

  it('haelt Speicherstand und Freigabe unten in Reichweite', () => {
    expect(entry()).toContain('<slot name="action" />')
    const page = read('./playerboard/trainings/[id].vue')
    expect(page).toContain('<template #action>')
    expect(page).toContain('Für die Mannschaft freigeben')
    expect(page).toContain('Entwurf, nur Trainer sehen ihn')
  })
})

describe('Kader', () => {
  const page = () => read('./playerboard/kader.vue')

  it('zeigt das Formular erst auf Wunsch', () => {
    expect(page()).toContain('<section v-if="adding"')
    expect(page()).toContain('adding = true')
    // Die naechste Mannschaft beginnt wieder mit der Liste.
    expect(page()).toContain('adding.value = false')
  })

  it('oeffnet Bearbeiten, Einladen und die Person ueber die Zeile', () => {
    expect(page()).toContain(':aria-expanded="canManage ? openId === player.id : undefined"')
    expect(page()).toContain('noch kein Konto')
    expect(page()).toContain('Zur Person')
  })
})
