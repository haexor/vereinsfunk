import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')
const stage = read('../components/MatchStage.vue')

describe('Matchspace pages', () => {
  it('enlarges the view on the page, so that menus and iPhones work in fullscreen', () => {
    expect(stage).toContain('document.documentElement.requestFullscreen?.()')
    expect(stage).not.toContain('stage.value?.requestFullscreen')
    expect(stage).toContain("'fixed inset-0 z-50")
  })

  it('leaves Escape to an open menu', () => {
    expect(stage).toContain('document.querySelector(\'[role="listbox"]\')')
    expect(stage).toContain("addEventListener('keydown', onKeydown, true)")
  })

  it('returns to the games when another team is chosen on a game', () => {
    expect(read('./matchspace/spiele/[gameId].vue')).toContain("navigateTo('/matchspace/spiele')")
  })

  it('reports the answer of the service to the page', () => {
    expect(read('../composables/useMatchspace.ts')).toContain("response.status === 404 ? 'matchspace_missing' : 'matchspace_error'")
  })
})
