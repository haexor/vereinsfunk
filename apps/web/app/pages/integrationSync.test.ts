import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const PAGES_DIR = join(import.meta.dirname, '.')

// Warteschleife und Antwortreihenfolge der Seite einer Quelle -- ohne Seiten-Mount nur im Quelltext
// festzuhalten, dieselbe Bauart wie targetPlatformDefaults.test.ts.
describe('Datenquellen', () => {
  const page = () => readFileSync(join(PAGES_DIR, 'einstellungen/datenquellen/[id].vue'), 'utf8')

  it('wartet auf einen HTTP-Abgleich nur befristet und nicht ueber das Verlassen der Seite hinaus', () => {
    expect(page()).toContain('while (!unmounted && route.params.id === sourceId && Date.now() < deadline) {')
    expect(page()).toContain('onUnmounted(() => { unmounted = true })')
    expect(page()).toContain('if (unmounted) return\n    await reload()')
  })

  it('zeigt Verlauf und Fragen nur aus dem zuletzt gestarteten Abruf', () => {
    expect(page()).toContain('if (!isLatest()) return false\n    runs.value = loadedRuns')
  })

  // Das Dateifeld ist nach der Vorschau wieder leer; eine noch gehaltene Datei ginge unsichtbar mit.
  it('vergisst die Datei, sobald die Vorschau zu ist', () => {
    expect(page()).toContain('watch(preview, (run) => { if (!run) file.value = null })')
  })

  it('uebernimmt erst, nachdem die Vorschau zu sehen war', () => {
    expect(page()).toContain("v-if=\"runSummary(preview).length\" class=\"min-h-11\" :disabled=\"busy\" @click=\"sync('apply')\"")
    expect(page().match(/sync\('apply'\)/g)).toHaveLength(1)
  })
})
