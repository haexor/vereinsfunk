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
    const ask = read('../components/PlayerboardTeamEmpty.vue')
    expect(ask).toContain('Welche Mannschaft?')
    expect(ask).toContain('if (teams.value.length === 1) teamId.value = teams.value[0]!.id')
  })

  it('folgt auf der Seite eines Trainings dessen Mannschaft', () => {
    expect(read('./playerboard/trainings/[id].vue')).toContain('watch(() => teamPath.value?.teamId')
  })
})
