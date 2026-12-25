import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const page = (path: string) => readFileSync(join(import.meta.dirname, path), 'utf8')

// Ablaeufe ohne Seiten-Mount nur im Quelltext festzuhalten, dieselbe Bauart wie organizationSwitch.test.ts.
describe('Formularzustand beim Bereichswechsel', () => {
  it('verwirft Abteilungen des vorigen Vereins auch bei vereinsweitem Recht', () => {
    const directory = page('verzeichnis.vue')
    expect(directory).toContain("else if (!list.some((department) => department.id === filterDepartmentId.value)) filterDepartmentId.value = ''")
    expect(directory).toContain("if (!list.some((department) => department.id === createForm.departmentId)) createForm.departmentId = canReadOrgWide.value ? '' : list[0]?.id ?? ''")
    const consents = page('einwilligungen.vue')
    expect(consents).not.toContain('if (canManageOrgWide.value) return\n')
    expect(consents).toContain("filterDepartmentId.value = canManageOrgWide.value ? '' : list[0]?.id ?? ''")
  })

  it('leert die gewaehlte Person beim Vereinswechsel', () => {
    expect(page('einwilligungen.vue')).toContain("watch(organizationId, () => { registerForm.directoryPersonId = ''; requestForm.directoryPersonId = '' })")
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
    const workshop = page('erstellen.vue')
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
    const workshop = page('erstellen.vue')
    expect(workshop).toContain('if (!explicit && !required && !draftChanged()) return false')
    expect(workshop).toContain('JSON.stringify({ ...draftPayload(), serverDraftId: serverDraftId.value, synced: !draftChanged() })')
    expect(workshop).toContain('async function applyDraft({ serverDraftId: id, payload, synced }')
    expect(workshop).toContain('  serverDraftId.value = id\n')
  })
})

describe('Erfolg und Fehler', () => {
  it('meldet eine gespeicherte Strukturaenderung nicht als Fehlschlag, wenn nur die Sitzung nicht neu laedt', () => {
    expect(page('struktur.vue')).toMatch(/async function reload\(\) \{\n(?: {2}\/\/.*\n)* {2}await refreshSession\(\)\.catch\(\(\) => undefined\)\n {2}await load\(\)/)
  })

  it('verraet bei der Anmeldung nicht, ob es ein Konto gibt, und zeigt andere Fehler weiter', () => {
    expect(page('anmelden.vue')).toContain("if (error && error.code !== 'otp_disabled') throw error")
  })

  it('zaehlt veroeffentlichte Beitraege in der Datenbank statt in der auf 1000 Zeilen begrenzten Liste', () => {
    const dashboard = page('../composables/usePostsOverview.ts')
    expect(dashboard).toContain("select('id', { count: 'exact', head: true })")
    expect(dashboard).toContain('published: published.count ?? 0')
  })
})
