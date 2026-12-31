import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

// Ohne Mount nur im Quelltext festzuhalten, dieselbe Bauart wie AccountDeletionCard.test.ts.
it('asks before signing out would lose an unsaved post', () => {
  const menu = readFileSync(new URL('./UserMenu.vue', import.meta.url), 'utf8')
  expect(menu).toContain('if (hasUnsavedDraft() && !(await confirmAction({')
  expect(menu.indexOf('confirmAction({')).toBeLessThan(menu.indexOf('await signOut()'))
  expect(menu).toContain('@select="leave()"')
})
