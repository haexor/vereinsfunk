import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const source = readFileSync(new URL('./LegalOrganizationProfileForm.vue', import.meta.url), 'utf8')

describe('responsible person', () => {
  it('comes first, because the start page links here for it', () => {
    expect(source.indexOf('Verantwortliche Ansprechperson')).toBeGreaterThan(0)
    expect(source.indexOf('Verantwortliche Ansprechperson')).toBeLessThan(source.indexOf('Name des Vereins'))
  })

  it('says that the task stays open without a person and offers the own name', () => {
    expect(source).toContain('Bis dahin bleibt die Aufgabe auf der Startseite offen.')
    expect(source).toContain('Mich eintragen')
  })
})
