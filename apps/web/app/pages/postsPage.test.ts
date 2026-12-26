import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const APP_DIR = join(import.meta.dirname, '..')
const read = (path: string) => readFileSync(join(APP_DIR, path), 'utf8')

// Ohne Seiten-Mount nur im Quelltext festzuhalten, dieselbe Bauart wie targetPlatformDefaults.test.ts.
describe('Beitraege', () => {
  const page = read('pages/beitraege/index.vue')

  it('laedt beim Wechsel der Gruppe neu und verwirft veraltete Antworten', () => {
    expect(page).toContain('useScopedLoad(() => `${organizationId.value}:${departmentId.value}:${teamId.value}`')
    expect(page).toContain('if (!isLatest()) return')
    // "Mehr anzeigen" haengt an, was zur gewaehlten Gruppe gehoert -- nicht an der Liste davor.
    expect(page).toMatch(/const isLatest = moreRuns\.begin\(\)/)
  })

  it('zeigt einen Ladefehler nie als leere Liste', () => {
    expect(page).toMatch(/<EmptyState v-else-if="!openFailed && !draftsFailed && !doneFailed/)
    for (const flag of ['openFailed', 'draftsFailed', 'doneFailed']) expect(page).toContain(`v-if="${flag}"`)
  })

  it('fragt Entwuerfe nur ab, wenn die Person schreiben darf', () => {
    expect(page).toContain('canCreate.value ? loadDrafts()')
  })

  it('zeigt keine Rohwerte des Status', () => {
    expect(page).not.toMatch(/\{\{[^}]*\.status/)
  })

  it('behaelt alte Links auf die Freigaben', () => {
    expect(read('pages/freigaben.vue')).toContain("definePageMeta({ redirect: '/beitraege' })")
    expect(read('modules/registry.ts')).not.toContain("label: 'Freigaben'")
  })
})

describe('Beitrag erstellen', () => {
  it('bietet Anlaesse und vorhandene Medien an, solange noch nichts begonnen ist', () => {
    expect(read('pages/erstellen.vue')).toMatch(/<PostStarters v-if="[^"]*!contentText[^"]*!additionalMediaAssetIds.length[^"]*"/)
    const starters = read('components/PostStarters.vue')
    expect(starters).toContain('reviewedOnly: true')
    expect(starters).toContain('<ContentSuggestionList')
    expect(starters).toContain('`/erstellen?mediaAssetId=${asset.id}`')
  })

  it('oeffnet einen Vorschlag auf derselben Seite als neuen Beitrag', () => {
    expect(read('pages/erstellen.vue')).toContain('definePageMeta({ key: (route) => route.fullPath })')
  })

  it('laesst keine ungenutzte Uebersicht zurueck', () => {
    for (const path of ['composables/usePostsOverview.ts', 'components/DashboardWeekPlan.vue', 'utils/dashboardWeek.ts']) expect(existsSync(join(APP_DIR, path)), path).toBe(false)
  })
})
