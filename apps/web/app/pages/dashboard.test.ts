import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const PAGES_DIR = join(import.meta.dirname, '.')

// Das Dashboard laedt direkt per Supabase-Client; ohne Seiten-Mount lassen sich Datenherkunft und
// Ladereihenfolge nur im Quelltext festhalten -- dieselbe Bauart wie targetPlatformDefaults.test.ts.
describe('Dashboard', () => {
  it('zaehlt offene Freigaben aus den Beitraegen des gewaehlten Bereichs', () => {
    const page = readFileSync(join(PAGES_DIR, 'index.vue'), 'utf8')

    // approval_requests hat keine Statusspalte und keinen Abteilungsbezug -- freigegebene Beitraege
    // blieben dort gezaehlt, und zwar fuer den ganzen Verein.
    expect(page).not.toContain(".from('approval_requests')")
    expect(page).toContain("countPosts().eq('status', 'awaiting_approval')")
    expect(page).toContain('status: PostStatus')
  })

  it('zaehlt in der Datenbank statt in der auf 1000 Zeilen begrenzten Beitragsliste', () => {
    const page = readFileSync(join(PAGES_DIR, 'index.vue'), 'utf8')

    expect(page).toContain(".select('id', { count: 'exact', head: true })")
    expect(page).toContain('openApprovals: openApprovalsResult.count ?? 0')
    expect(page).toContain('scheduledNext7Days: scheduledResult.count ?? 0')
    expect(page).toContain('buildDashboardWeek(timezone.value, weekResult.data ?? [])')
  })

  it('fuehrt den Schritt zur Ansprechperson auf die Seite, auf der sie sich aendern laesst', () => {
    const page = readFileSync(join(PAGES_DIR, 'index.vue'), 'utf8')

    // /onboarding beginnt immer mit dem Anlegen eines neuen Vereins.
    expect(page).not.toContain("href: '/onboarding'")
    expect(page).toContain("href: '/einstellungen/recht'")
  })

  it('zeigt Vereinsaufgaben nur Personen, die sie erledigen koennen', () => {
    const page = readFileSync(join(PAGES_DIR, 'index.vue'), 'utf8')

    expect(page).toContain("!activeTeamId.value &&\n    hasPermission(activeOrganization.value?.organizationRoles ?? [], 'organization.manage')")
    expect(page).toContain('if (!canSetUpOrganization.value) {')
    expect(page).toContain('v-else-if="socialMediaActive && canSetUpOrganization && !loadingDashboard"')
  })

  it('protokolliert beim Verwerfen eines Vorschlags nur den Statuscode, nie den FetchError', () => {
    const list = readFileSync(join(PAGES_DIR, '../components/ContentSuggestionList.vue'), 'utf8')

    // Der FetchError von ofetch enthaelt options.headers.authorization mit dem Bearer-JWT.
    expect(list).not.toContain('console.error(error)')
    expect(list).toContain("'Anlassvorschlag konnte nicht verworfen werden',\n      error instanceof ApiRequestError ? error.statusCode : undefined,")
  })

  it('prueft die Onboarding-Antwort am Vertrag statt sie nur zu casten', () => {
    const page = readFileSync(join(PAGES_DIR, 'index.vue'), 'utf8')

    expect(page).not.toContain('$fetch<{ completedSteps: string[] }>')
    expect(page).toContain(".request('/v1/onboarding', { query: { organizationId } }, OnboardingStateSchema)")
  })

  it('zeigt in "Aktuelle Beitraege" die geladenen Beitraege statt eines festen Leertexts', () => {
    const page = readFileSync(join(PAGES_DIR, 'index.vue'), 'utf8')

    // Die Karte behauptete immer "Es liegen noch keine Beitraege vor", auch bei vorhandenen.
    expect(page).not.toContain('Diese Liste befüllt sich, sobald echte Beiträge')
    expect(page).toContain('recentPosts.value = (postsResult.data ?? []) as DashboardPost[]')
    expect(page).toContain('.limit(RECENT_POSTS_LIMIT)')
    expect(page).toContain(".order('created_at', { ascending: false })")
    expect(page).toContain('v-for="post in recentPosts"')
    expect(page).toContain('v-else-if="!loadingDashboard"')
  })

  it('laedt Kennzahlen und Vorschlaege bei einem Bereichswechsel neu und verwirft veraltete Laeufe', () => {
    const page = readFileSync(join(PAGES_DIR, 'index.vue'), 'utf8')
    const list = readFileSync(join(PAGES_DIR, '../components/ContentSuggestionList.vue'), 'utf8')

    // Ohne NuxtPage-Key bleibt die Seite beim Wechsel in der Sidebar montiert; geladen wurde nur
    // einmal beim Setup, die Kennzahlen gehoerten danach zum vorigen Bereich.
    expect(page).toContain('() => `${activeOrganizationId.value}:${activeDepartmentId.value}:${activeTeamId.value}:${socialMediaActive.value}`,\n  (_key, isLatest) => loadDashboard(isLatest),')
    expect(page.match(/if \(!isLatest\(\)\) return/g)).toHaveLength(2)
    // Die Vorschlaege laden mit Verein und Abteilung neu und haengen am aktiven Modul.
    expect(page).toContain('<ContentSuggestionList\n          v-if="socialMediaActive"')
    expect(list).toContain('useScopedLoad(() => `${props.organizationId}:${props.departmentId}:${props.teamId}`')
    expect(list).toContain('if (!isLatest()) return\n    suggestions.value = response.suggestions')
  })
})
