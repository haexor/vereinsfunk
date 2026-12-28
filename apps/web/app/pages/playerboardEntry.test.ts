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

// Befunde aus dem Review von PR 329.
describe('Speichern nur, was gemeint ist', () => {
  const entry = () => read('../components/PlayerboardPointEntry.vue')

  it('schickt ein Formular nur ueber seinen Speichern-Knopf ab', () => {
    // ShadcnButton setzt keinen type: in einem Formular schickt er es sonst ab.
    for (const path of ['./playerboard/kader.vue', './playerboard/trainings/[id].vue']) {
      for (const [form] of read(path).matchAll(/<form\b.*?<\/form>/g)) {
        for (const [button] of form.matchAll(/<ShadcnButton\b(?:"[^"]*"|[^>"])*>/g)) expect(button, path).toMatch(/ type="(button|submit)"/)
      }
    }
  })

  it('behaelt die Adresse der Einladung im offenen Bearbeiten-Formular', () => {
    expect(read('./playerboard/kader.vue')).toContain('if (openId.value === player.id) editForm.email = email')
  })

  it('wechselt nicht die Kategorie, solange ein Wert ungueltig ist', () => {
    expect(entry()).toContain('@click="choose(item.id)"')
    expect(entry()).toContain('if (hasInvalid.value) {')
  })

  it('gibt erst frei, wenn alle Werte gespeichert sind', () => {
    expect(entry()).toContain('defineExpose({ saveAll })')
    expect(read('./playerboard/trainings/[id].vue')).toContain('if (!(await pointEntry.value?.saveAll())) {')
  })

  it('haelt die untere Leiste nur dann ueber dem Hauptmenue, wenn es eines gibt', () => {
    expect(entry()).toContain('bottom-[var(--menu-height,0px)]')
    expect(read('../components/AppShell.vue')).toContain("'pb-16 lg:pb-0 [--menu-height:4rem]': areas.length > 1")
  })
})
