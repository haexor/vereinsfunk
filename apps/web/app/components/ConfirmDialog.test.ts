import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const APP_DIR = join(import.meta.dirname, '..')
const read = (path: string) => readFileSync(join(APP_DIR, path), 'utf8')

// Ohne Komponenten-Mount im Quelltext festgehalten; das Verhalten der Anfrage selbst prueft
// confirmAction.test.ts.
describe('ConfirmDialog', () => {
  const dialog = read('components/ConfirmDialog.vue')

  it('ist rot, ausser wenn nichts verloren geht', () => {
    expect(dialog).toContain(`:variant="pendingConfirm.isHarmless ? 'default' : 'destructive'"`)
    expect(read('pages/mitglieder/konto/[id].vue')).toContain('isHarmless: true')
  })

  it('shows the reason field only on request and hands the typed reason over', () => {
    expect(dialog).toMatch(/<UiTextarea v-if="pendingConfirm\.reason" v-model="reason" [^>]*:maxlength="pendingConfirm\.reason\.maxLength"/)
    expect(dialog).toContain('@click="pendingConfirm.settle(true, reason)"')
  })

  it('starts every request with an empty reason', () => {
    expect(dialog).toContain("watch(pendingConfirm, () => { reason.value = '' })")
  })

  it('replaces the browser dialogs everywhere', () => {
    const files = readdirSync(APP_DIR, { recursive: true, encoding: 'utf8' })
      .filter((file) => /\.(vue|ts)$/.test(file) && !file.endsWith('.test.ts'))
    expect(files.length).toBeGreaterThan(100)
    const native = /(?<![\w$.])(?:window\.)?(?:confirm|prompt|alert)\(/
    expect(files.filter((file) => native.test(read(file)))).toEqual([])
  })

  it('asks before a consent is revoked and sends the reason', () => {
    const page = read('components/PersonConsentCard.vue')
    expect(page).toContain('const confirmed = await confirmWithReason({')
    expect(page).toContain('if (!confirmed) return\n')
    expect(page).toContain("body: { revokedBy: 'organization', reason: confirmed.reason }")
    // Grenze von consent_records.revocation_reason in der API.
    expect(page).toContain("reason: { label: 'Grund (optional)', maxLength: 500 }")
  })

  it('asks before unsaved points are lost', () => {
    const entry = read('components/PlayerboardPointEntry.vue')
    expect(entry).toMatch(/await queue\.flush\(\)\n {2}if \(!queue\.hasUnsaved\(\)\) return true\n {2}return confirmAction\(\{/)
  })
})

describe('main.css', () => {
  it('defines the two colours that field labels read directly', () => {
    // Ohne --background scheint die Feldlinie durch die Beschriftung von UiInput und UiTextarea.
    const css = read('assets/css/main.css')
    expect(css).toContain('--background: var(--color-background);')
    expect(css).toContain('--foreground: var(--color-foreground);')
  })
})
