import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const PAGES_DIR = join(import.meta.dirname, '.')

// Zwei Funde aus dem Review von Paket 044 PR 1. Beide sind Reihenfolge- bzw. Herkunftsfragen, die
// sich nur im Quelltext festhalten lassen -- dieselbe Bauart wie channelComposition.test.ts.
describe('Zielplattform-Vorgaben', () => {
  it('reicht dem Umschalter nicht die eigene effective-Auflösung als Vorgabe von oben', () => {
    const page = readFileSync(join(PAGES_DIR, 'einstellungen/index.vue'), 'utf8')

    // `effective` einer Ebene rechnet ihre EIGENE Zeile mit: als „Vorgabe der übergeordneten Ebene"
    // durchgereicht, zeigte der Hinweis beim Umschalten auf „geerbt" genau den Wert, den der
    // Betreiber gerade abwählt -- und auf Vereinsebene eine übergeordnete Ebene, die es nicht gibt.
    expect(page).not.toContain(':effective-value="selectedEntry.effective.defaultTargetPlatforms')
    expect(page).toContain(':inherited-value="inheritedTargetPlatforms"')
    expect(page).toContain("if (entry.scope === 'organization') return []")
    // Die Vorgabe von oben kommt aus dem Eintrag der übergeordneten Ebene, nicht aus dem eigenen.
    expect(page).toContain("entries.value.find((item) => item.scope === 'department' && item.scopeId === selectedDepartmentId.value)")
    expect(page).toContain("entries.value.find((item) => item.scope === 'organization')")
    expect(page).toContain('parent ? parent.effective.defaultTargetPlatforms ?? [] : undefined')
  })

  it('lädt Verfügbarkeit und Stilprofile innerhalb der restoringDraft-Klammer', () => {
    const page = readFileSync(join(PAGES_DIR, '../components/PostComposer.vue'), 'utf8')

    // persistDraft hängt an einem Watcher mit flush: 'sync'. loadPlatformAvailability() schreibt
    // selectedPlatforms (seit diesem Paket die Vorgabe der Ebene, vorher alle verfügbaren) -- ohne
    // die Klammer lief persistDraft damit noch VOR restoreDraft()/loadDraftFromPost() und legte den
    // leeren Formularzustand über den gespeicherten bzw. wiedereroeffneten Entwurf: nach jedem
    // Neuladen war das getippte Quellmaterial still verloren.
    expect(page.replace(/\s+/g, ' ')).toContain(
      "restoringDraft = true const isInitialScope = isCurrentScope let hasUnsavedInput = false await Promise.all([loadProfiles(), loadPlatformAvailability()]) const resumePostId = UuidSchema.safeParse(route.query.postId) const resumeDraftId = UuidSchema.safeParse(route.query.draftId) const resumeSessionId = UuidSchema.safeParse(route.query.sessionId) const resumeMediaAssetId = UuidSchema.safeParse(route.query.mediaAssetId) const linkedOccasion = occasionReferenceFromQuery(route.query) if (resumeDraftId.success) await loadServerDraft(resumeDraftId.data) else if (resumePostId.success) await loadDraftFromPost(resumePostId.data) else if (resumeSessionId.success) await loadExistingSession(resumeSessionId.data) else if (resumeMediaAssetId.success) { /* PhotoAttachmentList fuellt sich selbst ueber initial-media-asset-ids */ } else if (linkedOccasion && linkedOccasion !== 'invalid') { startsEmpty = true // Ein neuer Beitrag zum Termin aus Kalender oder Anlassvorschlag, kein Wiederaufnehmen des letzten Entwurfs. await applyOccasion(linkedOccasion) if (occasion.value) communicationGoal.value = occasion.value.suggestedGoal } else if (route.query.neu === undefined) { if (linkedOccasion === 'invalid' || route.query.postId !== undefined || route.query.draftId !== undefined || route.query.sessionId !== undefined || route.query.mediaAssetId !== undefined) notice.value = 'Der Link zum Entwurf ist ungültig.' hasUnsavedInput = await restoreDraft() if (route.query.weiter !== undefined && !contentText.value && !occasion.value) notice.value = 'Der angefangene Beitrag ist nicht mehr da. Du kannst hier neu beginnen.' } else startsEmpty = true if (isInitialScope()) finishRestoring(hasUnsavedInput)",
    )
  })

  it('serialisiert serverseitige Entwurfs-Speicherungen mit eingefrorener Nutzlast', () => {
    const page = readFileSync(join(PAGES_DIR, '../components/PostComposer.vue'), 'utf8')

    expect(page).toContain('let serverDraftSaveChain: Promise<void> = Promise.resolve()')
    expect(page).toContain('const payload = draftPayload()')
    expect(page).toContain('const queuedSave = serverDraftSaveChain.then(async () =>')
    expect(page).toContain('serverDraftSaveChain = queuedSave.then(() => undefined)')
    expect(page).toContain('saveNumber === latestServerDraftSave')
  })

  it('bricht Kandidatenaktionen ab, wenn ihr verpflichtendes Speichern fehlschlägt', () => {
    const page = readFileSync(join(PAGES_DIR, '../components/PostComposer.vue'), 'utf8')

    expect(page).toContain('required = false')
    expect(page).toContain('return queuedSave')
    // createCandidate hat immer schon Entwurfsinhalt (die Aufrufe davor pruefen das) und bricht
    // deshalb bei einem fehlschlagenden verpflichtenden Speichern ab.
    expect(page.match(/if \(!\(await saveServerDraft\(\{ required: true \}\)\) \|\| !isLatest\(\)\) return/g) ?? []).toHaveLength(1)
    // acceptCandidate erreicht auch per ?sessionId= geoeffnete Sitzungen ohne Formularinhalt --
    // dort haette das verpflichtende Speichern nichts zu sichern und muss die Uebernahme nicht
    // blockieren.
    expect(page).toContain('if (hasDraftContent() && !(await saveServerDraft({ required: true }))) return')
  })
})
