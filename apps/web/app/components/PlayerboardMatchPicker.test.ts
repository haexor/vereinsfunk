import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')

describe('match selection', () => {
  it('offers the matches of the team on the analysis page and opens the chosen one', () => {
    const page = read('../pages/playerboard/spiele/[fixtureId].vue')
    expect(page).toContain('<PlayerboardMatchPicker')
    expect(page).toContain('loadMatches(')
    expect(page).toMatch(/navigateTo\(`\/playerboard\/spiele\/\$\{[^}]+\}\?team=/)
  })

  it('is the heading of the analysis page, so opponent and day appear once', () => {
    const page = read('../pages/playerboard/spiele/[fixtureId].vue')
    const template = page.slice(page.indexOf('<template>'))
    expect(template).toMatch(/<h1 v-if="matches\.length"[^>]*>\s*<PlayerboardMatchPicker [^>]*\blarge\b/)
    expect(template.match(/<PlayerboardMatchPicker/g)).toHaveLength(1)
    // Ohne Liste (Ladefehler) bleibt die Ueberschrift als Text.
    expect(template).toMatch(/<div v-else[^>]*>\s*<h1/)
  })

  it('takes the team from the address again when going back to another match', () => {
    expect(read('../pages/playerboard/spiele/[fixtureId].vue')).toContain('watch([fixtureId, () => route.query.team], applyRequestedTeam)')
  })

  it('is the same control on the list page', () => {
    expect(read('../pages/playerboard/spiele/index.vue')).toContain('<PlayerboardMatchPicker')
  })
})
