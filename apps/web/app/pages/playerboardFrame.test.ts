import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')

// Plan 063, Paket 1. Ohne Seiten-Mount nur im Quelltext festzuhalten.
describe('PlayerBoard-Rahmen', () => {
  it('hat keine zweite Mannschaftswahl neben der oben', () => {
    const pages = readdirSync(new URL('./playerboard', import.meta.url), { recursive: true, encoding: 'utf8' }).filter((file) => file.endsWith('.vue'))
    expect(pages.filter((file) => read(`./playerboard/${file}`).includes('PlayerboardTeamPicker'))).toEqual([])
    expect(existsSync(new URL('../components/PlayerboardTeamPicker.vue', import.meta.url))).toBe(false)
    expect(read('../composables/usePlayerboardTeam.ts')).not.toContain('vf-playerboard-team')
  })

  it('beginnt mit der Rangliste und leitet die alte Adresse dorthin', () => {
    expect(read('./playerboard/index.vue')).toContain('<PageHeader title="Rangliste">')
    expect(read('./playerboard/rangliste.vue')).toContain("redirect: '/playerboard'")
  })

  it('fragt nach der Mannschaft und waehlt die einzige selbst', () => {
    const ask = read('../components/ModuleTeamChoice.vue')
    expect(ask).toContain('Welche Mannschaft?')
    expect(ask).toContain('if (!teamId.value && teams.value.length === 1) teamId.value = teams.value[0]!.id')
    // Auch wenn oben gewechselt wird, waehrend die Frage schon steht.
    expect(ask).toContain('watch(teams, ')
  })

  it('folgt auf der Seite eines Trainings dessen Mannschaft', () => {
    const page = read('./playerboard/trainings/[id].vue')
    expect(page).toContain('watch(() => teamPath.value?.teamId')
    // Auch die eines anderen Vereins: Verein, Abteilung und Mannschaft zusammen setzen.
    expect(page).toContain('activeScope.value = { organizationId, departmentId, teamId }')
  })

  it('zeigt beim Mannschaftswechsel nicht die Rangliste der vorigen', () => {
    expect(read('./playerboard/index.vue').replace(/\s+/g, ' ')).toContain('watch(teamId, async () => { items.value = [] loading.value = true')
  })
})
