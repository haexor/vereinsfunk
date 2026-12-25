import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const read = (path: string) => readFileSync(join(import.meta.dirname, '..', path), 'utf8')

// Ohne Seiten-Mount nur im Quelltext festzuhalten, dieselbe Bauart wie consentPage.test.ts.
describe('Freigeben', () => {
  it('fuehrt aus der Liste zum Beitrag, statt ohne Text und Bild entscheiden zu lassen', () => {
    const page = read('pages/freigaben.vue')

    expect(page).not.toContain('/decide')
    expect(page).toContain('withScope(task.to, task.scope)')
  })

  it('erklaert eine inzwischen invalidierte Freigabe und laedt den Beitrag neu', () => {
    const page = read('pages/beitraege/[id].vue')

    expect(page).toMatch(/error\.code === 'approval_invalidated'/)
    expect(page).toMatch(/finally \{\n\s+deciding\.value = false\n/)
  })

  it('verlangt eine Begruendung, wenn der Beitrag zurueckgeht', () => {
    expect(read('pages/beitraege/[id].vue')).toContain("if (decision !== 'approved' && !reason.value.trim())")
  })

  it.each(['pages/beitraege/index.vue', 'pages/assistent.vue'])('%s verlinkt die Beitragsseite', (path) => {
    expect(read(path)).toContain('`/beitraege/${')
  })
})
