import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const PAGES_DIR = join(import.meta.dirname, '.')

// Ablauf- und Reihenfolgefragen der Textwerkstatt, die sich ohne Seiten-Mount nur im Quelltext
// festhalten lassen -- dieselbe Bauart wie targetPlatformDefaults.test.ts.
describe('Textwerkstatt-Entwurf', () => {
  it('begrenzt das Freitextfeld auf die Laenge, die der Werkstatt-Entwurf speichern kann', () => {
    const page = readFileSync(join(PAGES_DIR, '../components/PostComposer.vue'), 'utf8')

    // Vorher erlaubte das Feld 10.000 Zeichen, der Entwurfsvertrag aber nur 5.000 -- die vor jeder
    // Generierung verpflichtende Speicherung scheiterte und blockierte die Generierung.
    expect(page).not.toContain('maxlength="10000"')
    expect(page).toContain('const CONTENT_TEXT_MAX_LENGTH = TextWorkshopDraftPayloadSchema.shape.observation.maxLength')
    expect(page).toContain(':maxlength="CONTENT_TEXT_MAX_LENGTH"')
    expect(page).toContain('if (contentText.value.length > CONTENT_TEXT_MAX_LENGTH)')
  })

  it('legt nach dem Uebernehmen beim Verlassen der Seite keinen neuen Entwurf an', () => {
    const page = readFileSync(join(PAGES_DIR, '../components/PostComposer.vue'), 'utf8')

    // acceptCandidate setzt serverDraftId zurueck, behaelt aber den Formularinhalt -- ohne die
    // Sperre speicherte onBeforeRouteLeave ihn unter einer frischen UUID als verwaisten Entwurf.
    expect(page).toContain("    isAccepted = true\n    clearDraft()\n    serverDraftId.value = null\n    await navigateTo(`/beitraege/${accepted.postId}`)")
    expect(page).toContain('if (isAccepted || restoringDraft || !scope.value?.organizationId')
    expect(page).toContain('if (isAccepted || restoringDraft || !hasDraftContent()) return')
    expect(page).toContain('scopeRuns.begin(); await saveServerDraft() })')
  })

  it('verwirft eine Sitzungsantwort, deren Sitzung inzwischen ersetzt wurde', () => {
    const page = readFileSync(join(PAGES_DIR, '../components/PostComposer.vue'), 'utf8')

    // Nach einem Bereichswechsel (sessionId = null) schrieb eine noch laufende Poll-Antwort den
    // alten Kandidaten zurueck; der Poll lief dann unbegrenzt weiter.
    expect(page).toContain('const requestedSessionId = sessionId.value')
    expect(page).toContain('/v1/text-workshop/sessions/${requestedSessionId}')
    expect(page).toContain('if (sessionId.value !== requestedSessionId) return\n  candidate.value =')
  })

  // Kalender und Anlassvorschlaege verlinkten schon auf ?fixtureId=/?clubEventId=, die Seite
  // ignorierte beides und zeigte ein leeres Formular.
  it('startet aus einem Termin-Link einen neuen Beitrag mit dem Termin statt den letzten Entwurf', () => {
    const page = readFileSync(join(PAGES_DIR, '../components/PostComposer.vue'), 'utf8')

    expect(page).toContain('const linkedOccasion = occasionReferenceFromQuery(route.query)')
    expect(page).toContain("else if (linkedOccasion && linkedOccasion !== 'invalid') {")
    expect(page).toContain('if (occasion.value) communicationGoal.value = occasion.value.suggestedGoal')
    expect(page).toContain('<TextWorkshopOccasion v-if="occasion" :occasion="occasion" :timezone="organizationTimezone" @remove="clearOccasion" />')
  })

  it('erzeugt aus den Fakten des Termins auch ohne eigenen Text und behaelt den Termin im Entwurf', () => {
    const page = readFileSync(join(PAGES_DIR, '../components/PostComposer.vue'), 'utf8')

    expect(page).toContain("if (!contentText.value.trim() && !Object.keys(occasionFacts.value).length)")
    expect(page).toContain('return { facts: { ...occasionFacts.value }, observations: splitObservations(contentText.value.trim()), quotes: [] }')
    expect(page).toContain('targetPlatforms: selectedPlatforms.value, ...occasionReference(occasion.value),')
    expect(page).toContain("maxCharactersOverride: String(maxCharactersOverride.value), ...occasionReference(occasion.value) }")
    // Beim Wiedereroeffnen verschwinden die Fakten nur aus dem Text, wenn der Anlass wirklich geladen ist.
    expect(page).toContain("...(occasion.value ? [] : Object.entries(draftSession.source_material.facts)")
    // Ein nur geoeffneter Termin-Link legt beim Verlassen keinen Entwurf an.
    expect(page).toContain('const hasContent = hasDraftContent() || (required && occasion.value !== null)')
  })

  it('findet einen begonnenen Text nach dem Neuladen wieder, auch wenn die Adresse einen neuen Beitrag begonnen hat', () => {
    const page = readFileSync(join(PAGES_DIR, '../components/PostComposer.vue'), 'utf8')

    expect(page).toContain("window.history.replaceState({ ...window.history.state, current: '/erstellen?weiter=1' }, '', '/erstellen?weiter=1')")
    expect(page).toContain('() => { rememberInAddress(); persistDraft(); queueServerDraftSave() }')
  })

  it('oeffnet keinen Beitrag mehr, wenn die Person inzwischen weitergegangen ist oder die Gruppe gewechselt hat', () => {
    const page = readFileSync(join(PAGES_DIR, '../components/PostComposer.vue'), 'utf8')
    const accept = page.slice(page.indexOf('async function acceptCandidate'), page.indexOf('// \'accepted\' wird seit'))

    expect(accept).toContain('const isLatest = isCurrentScope')
    expect(accept).toContain('if (!isLatest()) return\n    const draft = { key: draftKey.value, id: serverDraftId.value }')
    expect(accept).toMatch(/\/accept`[\s\S]*if \(!isLatest\(\)\) \{ if \(draft\.key .*removeItem\(draft\.key\); return \}[\s\S]*isAccepted = true/)
    expect(page).toContain('onBeforeRouteLeave(async () => { requestedCandidateIds = []; isCurrentScope = scopeRuns.begin(); await saveServerDraft() })')
  })
})
