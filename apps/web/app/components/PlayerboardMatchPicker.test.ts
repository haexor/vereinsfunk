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

  it('takes the team from the address again when going back to another match', () => {
    expect(read('../pages/playerboard/spiele/[fixtureId].vue')).toContain('watch([fixtureId, () => route.query.team], applyRequestedTeam)')
  })

  it('is the same control on the list page', () => {
    expect(read('../pages/playerboard/spiele/index.vue')).toContain('<PlayerboardMatchPicker')
  })
})
