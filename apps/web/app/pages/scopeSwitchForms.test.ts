import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const page = (path: string) => readFileSync(join(import.meta.dirname, path), 'utf8')

// Ablaeufe ohne Seiten-Mount nur im Quelltext festzuhalten, dieselbe Bauart wie organizationSwitch.test.ts.
describe('Formularzustand beim Bereichswechsel', () => {
  it('leert die gewaehlte Person beim Vereinswechsel', () => {
    expect(page('datenschutz/anfragen.vue')).toContain("watch(organizationId, () => { createForm.directoryPersonId = '' })")
  })

  it('zieht die automatisch gefuellte Bezeichnung einer Betroffenenanfrage nach, eigene Eingaben nicht', () => {
    expect(page('datenschutz/anfragen.vue')).toContain('(createForm.subjectLabel && createForm.subjectLabel !== autoFilledLabel)) return')
  })

  it('zeigt im Assistenten keine Uebersicht oder Meldung des vorigen Bereichs', () => {
    const assistant = page('assistent.vue')
    expect(assistant).toContain('.then((value) => { if (isCurrentScope()) workspace.value = value })')
    expect(assistant).toContain('} catch (error) {\n    if (!isCurrentScope()) return\n    if (executed)')
  })

  it('schreibt in der Textwerkstatt nur den juengsten Bereich', () => {
    const workshop = page('../components/PostComposer.vue')
    expect(workshop).toContain('restoringDraft = true; isCurrentScope = scopeRuns.begin();')
    expect(workshop.match(/const isLatest = isCurrentScope\n/g)?.length).toBeGreaterThanOrEqual(5)
    expect(workshop).toContain('if (!isLatest()) return\n    platforms.value = response')
    expect(workshop).toContain('if (isLatest()) profiles.value = response.profiles')
    // Sonst entstuende die Textgeneration im neuen Bereich oder ihr Ergebnis erschiene dort.
    expect(workshop).toContain('if (!(await saveServerDraft({ required: true })) || !isLatest()) return')
    expect(workshop).toContain('if (!isLatest()) return; sessionId.value = created.sessionId')
  })
})

describe('Entwurf der Textwerkstatt', () => {
  it('speichert beim Verlassen nur, was seit dem Laden geaendert wurde, und immer unter derselben ID', () => {
    const workshop = page('../components/PostComposer.vue')
    expect(workshop).toContain('if (!required && !draftChanged()) return false')
    expect(workshop).toContain('JSON.stringify({ ...draftPayload(), serverDraftId: serverDraftId.value, synced: !draftChanged() })')
    expect(workshop).toContain('async function applyDraft({ serverDraftId: id, payload, synced }')
    expect(workshop).toContain('  serverDraftId.value = id\n')
  })
})

describe('Erfolg und Fehler', () => {
  it('meldet eine gespeicherte Strukturaenderung nicht als Fehlschlag, wenn nur die Sitzung nicht neu laedt', () => {
    const structure = page('../composables/useClubStructure.ts')
    expect(structure).toMatch(/async function refresh\(\) \{\n(?: {4}\/\/.*\n)* {4}await refreshSession\(\)\.catch\(\(\) => undefined\)\n {4}await reload\(\)/)
  })

  it('verraet bei der Anmeldung nicht, ob es ein Konto gibt, und zeigt andere Fehler weiter', () => {
    expect(page('anmelden.vue')).toContain("if (error && error.code !== 'otp_disabled') throw error")
  })
})
