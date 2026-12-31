import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// Ohne Mount nur im Quelltext festzuhalten, dieselbe Bauart wie pages/accessPage.test.ts.
const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')

describe('Gruppen einer Person', () => {
  const card = read('./PersonGroupsCard.vue')

  it('steht auf der Seite der Person und wechselt mit ihr', () => {
    expect(read('../pages/personen/[id].vue')).toContain('<PersonGroupsCard v-if="personOrganization" :key="`groups-${record.person.id}`"')
    // Sonst zeigte „Mannschaften“ nach dem Entfernen noch den alten Stand.
    expect(read('../pages/personen/[id].vue')).toContain('const reloadGroups = () => Promise.all([reloadRecord(), reloadProfile()])')
    expect(read('../pages/personen/[id].vue')).toContain('@changed="reloadGroups"')
  })

  it('fragt, bevor jemand aus einer Gruppe entfernt wird', () => {
    expect(card).toContain('if (!(await confirmAction(')
  })

  it('fuehrt zur Liste, wenn man die Person danach nicht mehr sieht', () => {
    expect(card).toContain("losesSight ? () => navigateTo('/mitglieder') : undefined")
  })

  it('bietet Entfernen und Hinzufuegen nur fuer die eigenen Gruppen an', () => {
    expect(card).toContain("useCan('directory.read', scope)")
    expect(card).toContain('v-if="row.canRemove"')
  })

  it('sagt, wenn es weitere Gruppen gibt, die verborgen bleiben', () => {
    expect(card).toContain('v-if="hasOtherAssignments"')
  })
})
