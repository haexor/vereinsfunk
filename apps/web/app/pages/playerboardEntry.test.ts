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
    expect(page()).toContain('<section v-if="adding && canManage"')
    expect(page()).toContain('adding = true')
    // Die naechste Mannschaft beginnt wieder mit der Liste.
    expect(page()).toContain('adding.value = false')
  })

  // specs/010 US2: Personen entstehen und aendern sich allein unter "Mitglieder".
  it('waehlt nur Personen der Mannschaft aus, mehrere auf einmal', () => {
    expect(page()).toContain('v-model="selected" type="checkbox" :value="person.id"')
    expect(page()).not.toContain('Neu anlegen')
    for (const field of ['firstName', 'lastName', 'birthYear', 'email']) expect(page()).not.toContain(`Form.${field}`)
  })

  it('schickt nur ab, was zur Wahl steht, und zeigt die Auswahl nur Trainern', () => {
    expect(page()).toContain('selected.value.filter((id) => candidates.value.some((person) => person.id === id))')
    expect(page()).toContain('<section v-if="adding && canManage"')
    expect(page()).toContain('Für diese Mannschaft steht noch niemand zur Wahl.')
    expect(page()).toContain('Noch einmal versuchen')
    expect(read('./mitglieder/neu.vue')).toContain('<Select v-model="group" :disabled="lockedToSquad">')
    // Gesperrt nur auf der Mannschaft, die oben steht -- nicht auf dem, was gerade ausgewaehlt ist.
    expect(read('./mitglieder/neu.vue')).toContain('fromSquad && !!scope.value?.teamId && group.value === toScopeSelection(scope.value)')
  })

  it('laesst waehrend des Aufnehmens nicht schliessen und schickt nichts Unsichtbares ab', () => {
    expect(page()).toContain(':disabled="creating" @click="closeAdding">Fertig')
    expect(page()).toContain(':disabled="creating || directoryFailed || selected.length === 0"')
  })

  it('haelt an einer abgelehnten Person die uebrigen nicht auf', () => {
    expect(page()).toContain("const rejectedForOnePerson = ['player_already_in_team', 'person_not_in_team', 'person_left']")
    expect(page()).toContain('if (rejected.length) await reloadSquad(targetTeamId)')
  })

  it('verliert keine Meldung, wenn nach einer Ablehnung noch etwas scheitert', () => {
    expect(page()).toContain('actionError.value = [...rejected, ...failed].join')
    expect(page()).toContain(':disabled="busyId !== null || creating"')
  })

  it('fuehrt zu "Person hinzufuegen" mit der Mannschaft und von dort zurueck', () => {
    expect(page()).toContain("withScope('/mitglieder/neu?von=kader'")
    const create = read('./mitglieder/neu.vue')
    expect(create).toContain("const fromSquad = route.query.von === 'kader'")
    expect(create).toContain("await navigateTo('/playerboard/kader?aufnehmen=1')")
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

  it('laedt nur mit hinterlegter Adresse ein und verweist sonst zur Person', () => {
    const page = read('./playerboard/kader.vue')
    expect(page).toContain('v-if="canInvite && !player.hasAccount && !player.unavailable && player.email"')
    expect(page).toContain("player.unavailable === 'not_in_team'")
    expect(page).toContain("player.unavailable === 'left'")
    expect(page).toContain('Für eine Einladung fehlt die E-Mail-Adresse.')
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
