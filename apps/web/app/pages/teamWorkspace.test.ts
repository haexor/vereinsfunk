import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const read = (path: string) => readFileSync(join(import.meta.dirname, '..', path), 'utf8')

// Eine Mannschaft als Arbeitsbereich wirkt nur, wenn jede Seite sie an ihre Abfragen weitergibt und
// beim Wechsel neu laedt. Fehlt sie an einer Stelle, zeigt die Seite Daten der Abteilung oder legt
// dort an. Ohne Seiten-Mount im Quelltext festgehalten, Bauart wie dashboard.test.ts.
describe('Mannschaft als Arbeitsbereich', () => {
  it.each([
    ['pages/beitraege.vue', "if (teamId) query.eq('team_id', teamId)"],
    ['pages/kalender.vue', "postsQuery = postsQuery.eq('team_id', teamId)"],
    ['pages/kalender.vue', "fixturesQuery = fixturesQuery.eq('team_id', teamId)"],
    // Termine der Abteilung und des Vereins betreffen auch die Mannschaft, die einer anderen nicht.
    ['pages/kalender.vue', 'eventsQuery.or(`team_id.eq.${teamId},team_id.is.null`)'],
    ['pages/index.vue', "postsQuery = postsQuery.eq('team_id', teamId)"],
    ['pages/index.vue', "weekQuery = weekQuery.eq('team_id', teamId)"],
    ['pages/index.vue', "return teamId ? query.eq('team_id', teamId) : query"],
    ['pages/auswertung.vue', 'if (activeTeamId.value) query.teamId = activeTeamId.value'],
  ])('%s fragt nur Daten der Mannschaft ab: %s', (page, filter) => {
    expect(read(page)).toContain(filter)
  })

  it.each([
    ['pages/kalender.vue', '${activeTeamId.value}:${monthOffset.value}`'],
    ['pages/auswertung.vue', '${activeTeamId.value}:${range.value.from}'],
    ['pages/assistent.vue', "${scopeInput.value.teamId ?? ''}`"],
    ['pages/stilprofile.vue', 'watch([activeDepartmentId, activeTeamId]'],
    ['pages/bildkomposition.vue', 'watch([activeLevel, activeDepartmentId, activeTeamId]'],
    ['pages/erstellen.vue', "${scope.value?.organizationId ?? ''}:${scopeKey.value}`, async"],
  ])('%s laedt beim Wechsel der Mannschaft neu', (page, key) => {
    expect(read(page)).toContain(key)
  })

  it('trennt Entwuerfe und Anhaenge in der Textwerkstatt nach Mannschaft', () => {
    const page = read('pages/erstellen.vue')
    expect(page).toContain("scope.value?.teamId ? `${scope.value.departmentId}:${scope.value.teamId}` : scope.value?.departmentId ?? 'org'")
    expect(page).toContain('${scope.value.organizationId}:${scopeKey.value}` : null)')
    expect(page).toContain('body: { organizationId, departmentId, teamId, payload }')
    expect(page).toContain('departmentId: scope.value.departmentId, teamId: scope.value.teamId, communicationGoal')
    for (const component of ['PhotoAttachmentList', 'MediaAttachmentUpload', 'PhotoLayoutGallery']) {
      const tag = page.slice(page.indexOf(`<${component} `)).split('/>')[0]
      expect(tag, component).toContain('${scopeKey}`')
      expect(tag, component).toContain(':team-id="scope.teamId"')
    }
  })

  it('reicht die Mannschaft bis zu Upload, Medienliste, Einwilligungen und Komposition durch', () => {
    const upload = read('components/MediaAttachmentUpload.vue')
    expect(upload).toContain('departmentId: props.departmentId, teamId: props.teamId, file')
    expect(upload).toContain('teamId: props.teamId ?? undefined, reviewedOnly')
    const photo = read('components/PhotoAttachment.vue')
    expect(photo).toContain('departmentId: props.departmentId, teamId: props.teamId, file')
    expect(photo).toMatch(/'\/v1\/consents', \{ query: \{[^}]*teamId: props\.teamId \?\? undefined/)
    expect(read('components/PhotoAttachmentList.vue')).toContain(':team-id="teamId"')
    const layouts = read('components/PhotoLayoutGallery.vue')
    expect(layouts).toContain("props.teamId ? 'team' : 'department', props.departmentId, props.teamId ?? undefined")
    expect(layouts).toContain('teamId: props.teamId ?? undefined, presetId: preset.id')
    const suggestions = read('components/ContentSuggestionList.vue')
    expect(suggestions).toMatch(/content-suggestions`, \{ query: \{ teamId: teamId \?\? undefined/)
  })

  it('zeigt im Umschalter waehlbare Mannschaften und in der Fusszeile die eigene Rolle dort', () => {
    expect(read('components/SidebarScopeSwitcher.vue')).toContain('v-for="team in selectableTeams(item)"')
    expect(read('layouts/default.vue')).toContain('activeDepartment.value?.roles[0] ?? activeTeamRoles.value[0]')
  })
})
