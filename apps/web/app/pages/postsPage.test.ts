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
  it('fragt ohne Angabe in der Adresse zuerst nach dem Anlass', () => {
    const page = read('pages/erstellen.vue')
    expect(page).toContain('const isChoosing = Object.keys(useRoute().query).length === 0')
    expect(page).toContain('<PostComposer v-else />')
    const starters = read('components/PostStarters.vue')
    for (const to of ['/erstellen?weiter=1', '/erstellen?neu=1']) expect(starters).toContain(`to="${to}"`)
  })

  it('oeffnet nur einen hier angeforderten Vorschlag von selbst, denn ein Link allein legt keinen Beitrag an', () => {
    const composer = read('components/PostComposer.vue')
    expect(composer).toContain('if (!opensItself(candidate.value, requestedCandidateIds)) return\n  requestedCandidateIds = []\n  void acceptCandidate()')
    expect(composer.match(/requestedCandidateIds = created\.candidateIds/g)).toHaveLength(2)
    expect(composer).toMatch(/isAccepted = false;[^\n]*requestedCandidateIds = \[\]/)
  })

  it('bietet wie die Startseite nur Anlaesse aus Gruppen an, in denen das Modul an ist', () => {
    expect(read('components/PostStarters.vue')).toContain("canUsePermissionAtScope(moduleEntries.value, anchorScopes(organizationScope, target), target, 'post.create')")
  })

  it('zeigt auf Vereinsebene keine Bilder der Abteilungen, denn der Beitrag kann sie nicht verwenden', () => {
    expect(read('components/ReviewedImagePicker.vue')).toContain('clubWideOnly: props.departmentId ? undefined : true')
  })

  it('gilt nur als Ueberarbeitung, solange die Sitzung des Beitrags geladen ist', () => {
    const composer = read('components/PostComposer.vue')
    expect(composer).toMatch(/sessionId\.value = draftSession\.id\n\s+isRewriting\.value = true/)
    expect(composer).toMatch(/isAccepted = false;[^\n]*isRewriting\.value = false/)
  })

  it('oeffnet auch dann nichts mehr von selbst, wenn die Person zur Wahl des Anlasses zurueckgeht', () => {
    expect(read('components/PostComposer.vue')).toContain('onBeforeRouteUpdate(stopOpening)')
  })

  // Eine veraltete Personen-Pruefung leert die Fotoliste; der Hinweis dazu steht in der Galerie.
  it('erklaert, warum Fotos verschwinden, wenn sie sich nicht zusammenfuegen lassen', () => {
    const arrangement = read('components/PhotoArrangement.vue')
    const choice = arrangement.slice(arrangement.indexOf('<template v-if="mediaAssetIds.length >= 2">'))
    expect(choice.indexOf('</template>')).toBeGreaterThan(0)
    expect(choice.indexOf('<PhotoLayoutGallery v-if="mode === \'layout\'"')).toBeGreaterThan(choice.indexOf('</template>'))
  })

  it('behaelt Fotos und Eingaben, wenn das Schreiben fehlschlaegt', () => {
    expect(read('components/PostComposer.vue')).toContain('<div v-show="!isWriting && !candidateFinished && !isRewriting"')
  })

  it('zeigt eine fehlende Pflichtangabe, statt sie unter "Mehr einstellen" zu verstecken', () => {
    const composer = read('components/PostComposer.vue')
    expect(composer).toContain('asksForPlatforms.value = !selectedPlatforms.value.length')
    expect(composer).toContain('if (!selectedPlatforms.value.length) { asksForPlatforms.value = true;')
    expect(composer).toContain("if (maxCharacters === 'invalid') { settingsOpen.value = true;")
  })

  it('bietet nur gepruefte Bilder aus dem Bereich an', () => {
    expect(read('components/ReviewedImagePicker.vue')).toContain('reviewedOnly: true')
  })

  it('oeffnet einen Vorschlag auf derselben Seite als neuen Beitrag', () => {
    expect(read('pages/erstellen.vue')).toContain('definePageMeta({ key: (route) => route.fullPath })')
  })

  it('laesst keine ungenutzte Uebersicht zurueck', () => {
    for (const path of ['composables/usePostsOverview.ts', 'components/DashboardWeekPlan.vue', 'utils/dashboardWeek.ts']) expect(existsSync(join(APP_DIR, path)), path).toBe(false)
  })
})
