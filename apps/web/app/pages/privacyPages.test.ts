import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')

// Ohne Seiten-Mount nur im Quelltext festzuhalten, dieselbe Bauart wie targetPlatformDefaults.test.ts.
describe('Anfrage', () => {
  const page = read('./einstellungen/datenschutz/anfragen/[id].vue')

  it('speichert Notiz, Verlaengerung und Loeschung ueber die geprueften Helfer', () => {
    expect(page).toContain('body: withDraftNote(body, note.value, current.resolutionNote)')
    expect(page).toContain('extensionChange(extend, request.value?.extendedUntil ?? null)')
    expect(page).toContain('erasureNote(note.value, result.retained, today.value)')
  })

  it('erzeugt die Datei erneut und kann auf Offen zuruecksetzen', () => {
    expect(page).toContain("v-if=\"step.action === 'export'\"")
    expect(page).toContain("(['open', 'in_progress', 'partially_completed', 'rejected'] as DataSubjectRequestStatus[])")
  })
})

describe('Tarif', () => {
  const page = read('./einstellungen/tarif.vue')

  it('laesst jeden mit Einblick vergleichen, aber nur mit Recht wechseln', () => {
    expect(page).not.toContain('<ShadcnButton v-if="canChangePlan" variant="outline"')
    expect(page).toContain('<ShadcnButton v-else-if="canChangePlan" class="min-h-11"')
  })
})

describe('Meldungen nach einem Vereinswechsel', () => {
  it('verwirft im Impressum die Meldungen des vorigen Vereins', () => {
    const page = read('./einstellungen/impressum.vue')
    expect(page).toContain("errorMessage.value = ''\n  message.value = ''\n  loadError.value = ''")
    expect(page).toContain('} catch (error) {\n    if (organizationId.value !== id) return')
  })

  it('zeigt einen Fehler nur beim Verein, der ihn ausgeloest hat', () => {
    expect(read('./einstellungen/datenschutz/aufbewahrung.vue').match(/\} catch \{\n {4}if \(organizationId\.value !== id\) return/g)).toHaveLength(2)
    expect(read('./einstellungen/datenschutz/verarbeitungen.vue')).toContain('} catch {\n    if (organizationId.value !== id) return')
  })
})

describe('Getippte Eingaben', () => {
  it('schliesst nur das Formular der gespeicherten Verarbeitung', () => {
    expect(read('./einstellungen/datenschutz/verarbeitungen.vue')).toContain("if (editing.value === (method === 'POST' ? 'new' : saved.id)) editing.value = null")
  })

  it('behaelt eine noch nicht gespeicherte Verlaengerung bei anderen Aenderungen', () => {
    expect(read('./einstellungen/datenschutz/anfragen/[id].vue')).toContain('if (body.extendedUntil === undefined && unsavedExtension) Object.assign(extend, draft)')
  })
})
