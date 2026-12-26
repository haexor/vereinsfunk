import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')

// Ohne Seiten-Mount nur im Quelltext festzuhalten, dieselbe Bauart wie postsPage.test.ts.
describe('Mitglieder', () => {
  const page = read('./mitglieder/index.vue')

  it('laedt je Gruppe, Filter und Suche neu und verwirft veraltete Antworten', () => {
    expect(page).toMatch(/useScopedLoad\(\(\) => \[organizationId\.value, departmentId\.value, teamId\.value, filter\.value, search\.value, includeLeft\.value\]\.join/)
    expect(page.match(/if \(!isLatest\(\)\) return/g)?.length).toBeGreaterThanOrEqual(2)
  })

  it('zeigt nach einem Gruppenwechsel keine Personen der Gruppe davor', () => {
    expect(page).toContain('watch([organizationId, departmentId, teamId], () => { people.value = []; counts.value = null })')
  })

  it('zeigt einen Ladefehler nie als leere Liste', () => {
    expect(page).toContain('<p v-if="loadError" role="alert"')
    expect(page).toContain('<EmptyState v-else-if="!people.length"')
  })

  it('bietet keinen zweiten Abteilungsfilter an', () => {
    expect(page).not.toContain('<Select')
  })

  it('laesst Rollen, Einladungen und Vertrauen erreichbar, bis sie umgezogen sind', () => {
    const access = read('./mitglieder/zugang.vue')
    for (const part of ['sendInvitation', 'changeRole', 'removeMembership', 'saveTrust', 'revokeInvitation']) expect(access).toContain(`async function ${part}`)
  })
})

describe('Person hinzufuegen', () => {
  const page = read('./mitglieder/neu.vue')

  it('verlangt nur den Namen', () => {
    expect(page.match(/<UiInput[^>]*\brequired\b/g)).toHaveLength(2)
    expect(page).toContain('v-model="firstName"')
  })

  // Ohne Geburtsjahr haelt die API eine Person sonst fuer erwachsen, und die Unterschrift der Eltern entfiele.
  it('fragt ohne Geburtsjahr, ob die Person minderjaehrig ist', () => {
    expect(page).toMatch(/<label v-if="!birthYear"[^>]*><input v-model="isMinor" type="checkbox"/)
    expect(page).toContain(': { isMinor: isMinor.value }')
  })

  it('behaelt die Gruppe fuer die naechste Person und leert nur, was zur Person gehoert', () => {
    expect(page).toContain("firstName.value = ''; lastName.value = ''; birthYear.value = ''; email.value = ''")
  })
})
