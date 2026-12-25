import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const PAGES_DIR = join(import.meta.dirname, '../pages')

// Die Kennzahlen (frueher auf der Startseite) stehen auf /beitraege. Datenherkunft und Ladereihenfolge
// sind im Quelltext festgehalten -- dieselbe Bauart wie targetPlatformDefaults.test.ts.
describe('Beitragsuebersicht', () => {
  it('zaehlt offene Freigaben aus den Beitraegen des gewaehlten Bereichs', () => {
    const page = readFileSync(join(PAGES_DIR, '../composables/usePostsOverview.ts'), 'utf8')

    // approval_requests hat keine Statusspalte und keinen Abteilungsbezug -- freigegebene Beitraege
    // blieben dort gezaehlt, und zwar fuer den ganzen Verein.
    expect(page).not.toContain(".from('approval_requests')")
    expect(page).toContain("countPosts().eq('status', 'awaiting_approval')")
  })

  it('zaehlt in der Datenbank statt in der auf 1000 Zeilen begrenzten Beitragsliste', () => {
    const page = readFileSync(join(PAGES_DIR, '../composables/usePostsOverview.ts'), 'utf8')

    expect(page).toContain(".select('id', { count: 'exact', head: true })")
    expect(page).toContain('openApprovals: openApprovals.count ?? 0')
    expect(page).toContain('scheduledNext7Days: scheduled.count ?? 0')
    expect(page).toContain('buildDashboardWeek(organizationTimezone.value, week.data ?? [])')
  })

  it('protokolliert beim Verwerfen eines Vorschlags nur den Statuscode, nie den FetchError', () => {
    const list = readFileSync(join(PAGES_DIR, '../components/ContentSuggestionList.vue'), 'utf8')

    // Der FetchError von ofetch enthaelt options.headers.authorization mit dem Bearer-JWT.
    expect(list).not.toContain('console.error(error)')
    expect(list).toContain("'Anlassvorschlag konnte nicht verworfen werden',\n      error instanceof ApiRequestError ? error.statusCode : undefined,")
  })

  it('laedt Kennzahlen und Vorschlaege bei einem Bereichswechsel neu und verwirft veraltete Laeufe', () => {
    const page = readFileSync(join(PAGES_DIR, '../composables/usePostsOverview.ts'), 'utf8')
    const list = readFileSync(join(PAGES_DIR, '../components/ContentSuggestionList.vue'), 'utf8')

    // Ohne NuxtPage-Key bleibt die Seite beim Wechsel der Gruppe montiert; geladen wurde nur
    // einmal beim Setup, die Kennzahlen gehoerten danach zum vorigen Bereich.
    expect(page).toContain('() => `${organizationId.value}:${departmentId.value}:${teamId.value}`')
    expect(page).toContain('if (!isLatest()) return')
    expect(list).toContain('useScopedLoad(() => `${props.organizationId}:${props.departmentId}:${props.teamId}`')
    expect(list).toContain('if (!isLatest()) return\n    suggestions.value = response.suggestions')
  })
})
