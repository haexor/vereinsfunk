import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')

// Ohne Seiten-Mount nur im Quelltext festzuhalten, dieselbe Bauart wie accessPage.test.ts.
describe('Abteilungen', () => {
  const overview = read('./struktur/index.vue')
  const page = read('./struktur/[id].vue')
  const rules = read('../components/GroupRules.vue')

  it('zeigt in der Uebersicht nur die Gliederung; Verwalten liegt auf der Seite der Gruppe', () => {
    expect(overview).not.toMatch(/GroupRules|UsageBar|archived: /)
    expect(page).toContain('<GroupRules')
    expect(page).toContain('<GroupModules')
    expect(page).toContain('<UsageBar')
  })

  it('zeigt Knoepfe nur, wenn die Person die Gruppe verwalten darf', () => {
    expect(page).toContain('v-if="canManage && group.scope !== \'organization\'"')
    expect(overview).toContain('canAddTeam(')
  })

  // Ohne diesen Weg liesse sich die Marke einer Abteilung nur ueber die Gruppenwahl oben finden.
  it('fuehrt von der Seite einer Gruppe zu ihrer Marke', () => {
    expect(page).toContain("withScope('/marke', target)")
    expect(page).toContain("useCan('brand.manage'")
  })

  it('fragt vor dem Loeschen und bleibt bei einem Fehler auf der Seite', () => {
    const remove = page.slice(page.indexOf('async function remove('))
    expect(remove.indexOf('if (!(await confirmAction(')).toBeLessThan(remove.indexOf("method: 'DELETE'"))
    expect(remove.indexOf("method: 'DELETE'")).toBeLessThan(remove.indexOf("navigateTo('/struktur')"))
  })

  it('nennt die Ebene, die eine Regel festlegt, statt einen wirkungslosen Schalter zu zeigen', () => {
    expect(rules).toContain('lockedBy(')
    expect(rules).toMatch(/<ShadcnSwitch[\s\S]*?v-if="rule\.state\.canEdit && !rule\.lock"/)
  })

  // Die Uebersicht fuehrt zu jeder Gruppe, gleich welche oben gewaehlt ist.
  it('zeigt die Regel fuer Beitraege, wenn Social Media in dieser Gruppe aktiv ist, nicht in der oben gewaehlten', () => {
    expect(rules).not.toContain('isEnabled')
    expect(rules).toContain("hasModule(entries.value, props.group, 'social_media')")
  })

  it('bietet der Vereinsleitung das Anlegen einer Abteilung immer an, auch mit einer Abteilung als gewaehlter Gruppe', () => {
    expect(overview).toContain('v-if="canManageClub" #actions')
    expect(overview).not.toContain('activeDepartmentId')
  })

  it('unterscheidet einen Ladefehler von einem leeren Verein', () => {
    expect(overview.indexOf('loadError')).toBeLessThan(overview.indexOf('<EmptyState'))
  })
})
