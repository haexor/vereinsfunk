import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const read = (path: string) => readFileSync(join(import.meta.dirname, '..', path), 'utf8')

// Ohne Seiten-Mount nur im Quelltext festzuhalten, dieselbe Bauart wie consentPage.test.ts.
describe('Freigeben', () => {
  it('startet eine haengende Freigabe auf der Seite des Beitrags neu, mit Begruendung', () => {
    const page = read('pages/beitraege/[id].vue')

    expect(page).toContain('/reresolve`')
    expect(page).toContain('restartReason.value.trim().length < 10')
    // Ohne verbleibende Pruefung gibt der Neustart den Beitrag frei; dann laeuft nichts neu.
    expect(page).toContain('RESTART_MESSAGES[restarted.status]')
    // Auch neben der eigenen Entscheidung.
    expect(page).toContain('v-if="post.restartableApprovalId && !returning && !showsTextForm"')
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
