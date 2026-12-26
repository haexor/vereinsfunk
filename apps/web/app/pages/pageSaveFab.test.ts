import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const appDirectory = join(import.meta.dirname, '..')

describe('Seitenaktions-FAB', () => {
  it('behält Aktionen als roh markiert, damit sie beim Verlassen der Seite entfernt werden', () => {
    const composable = readFileSync(join(appDirectory, 'composables/usePageSaveFab.ts'), 'utf8')

    expect(composable).toContain('const registeredAction = markRaw(action)')
    expect(composable).toContain('activeAction.value === registeredAction')
  })
})
