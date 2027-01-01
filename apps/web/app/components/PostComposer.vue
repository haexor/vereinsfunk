<script setup lang="ts">
// Zweiter Schritt eines Beitrags: erzaehlen, Bild waehlen, schreiben lassen. Entwurfsspeicherung,
// Sitzungs-Polling und Uebernehmen teilen sich den Zustand und bleiben deshalb zusammen.
import { LoaderCircle } from '@lucide/vue'
import { MaxCharactersSchema, TEXT_GENERATION_DEFAULT_TEMPERATURE, TextGenerationPlatformAvailabilitySchema, TextWorkshopDraftPayloadSchema, TextWorkshopDraftRowSchema, UuidSchema, type SocialPlatform, type TextGenerationPlatformAvailability } from '@vereinsfunk/contracts'
import { z } from 'zod'
import { ApiRequestError } from '../utils/apiClient'
import { optionalNumber } from '../utils/numberInput'
import { CandidateSchema, CompositionSessionDraftSchema, draftScopeKey, markDraftSynced, opensItself, resolveStoredDraft, splitObservations, textDraftKey, type Candidate, type RestorableTextWorkshopDraft } from '../utils/textWorkshopDraft'
import { occasionReference, occasionReferenceFromQuery, type ScheduleOccasionReference } from '../utils/scheduleOccasion'

type Profile = { id: string | null; slug: string; kind: 'system' | 'persona' | 'custom'; name: string; description: string }
const DEFAULT_TEXT_WORKSHOP_PROFILE = 'lebendig_sportlich'
// Der Rohtext landet unveraendert in payload.observation des Werkstatt-Entwurfs. Jede Generierung
// setzt einen gespeicherten Entwurf voraus -- ein laengeres Feld liess die Speicherung am Vertrag
// scheitern und blockierte damit still die Generierung.
const CONTENT_TEXT_MAX_LENGTH = TextWorkshopDraftPayloadSchema.shape.observation.maxLength ?? 5_000
const api = useApiClient()
const route = useRoute()
const session = await useSession()
const scope = await useScope()
const { organizationTimezone } = await useActiveScope()
const notice = ref('')
const { occasion, loadOccasion, clearOccasion } = useScheduleOccasion(api)
// Fakten des Kalender-Anlasses gehen strukturiert an die API, die sie selbst nachprueft.
const occasionFacts = computed(() => occasion.value?.facts ?? {})
async function applyOccasion(reference: ScheduleOccasionReference) {
  if (!scope.value?.organizationId || (!reference.fixtureId && !reference.clubEventId)) return
  const isLatest = isCurrentScope
  const message = await loadOccasion({ organizationId: scope.value.organizationId, departmentId: scope.value.departmentId, teamId: scope.value.teamId }, reference)
  if (message && isLatest()) notice.value = message
}
const submitting = ref(false)
const sessionId = ref<string | null>(null)
const candidate = ref<Candidate | null>(null)
const profiles = ref<Profile[]>([])
const selectedProfile = ref<string>(DEFAULT_TEXT_WORKSHOP_PROFILE)
const platforms = ref<TextGenerationPlatformAvailability[]>([])
const selectedPlatforms = ref<SocialPlatform[]>([])
// v-model auf type="number" schreibt eine Zahl hinein, ein geleertes Feld ''.
const maxCharactersOverride = ref<string | number>('')
// Plan 047, PR 0: mehrere Fotos moeglich (frueher hoechstens eines, Plan 045 PR 0 Schritt 3) --
// nur reihum von PhotoAttachmentList befuellte Eintraege, die ihre Personen-Pruefung abgeschlossen haben.
const mediaAssetIds = ref<string[]>([])
// Plan 047, PR 1: gesetzt, sobald PhotoLayoutGallery mehrere Fotos zu einem zusammengefuegt hat --
// blendet PhotoAttachmentList aus, deren Slots nur den eigenen Upload-Ablauf kennen.
const composedPhotoPreview = ref<{ mediaAssetId: string; signedUrl: string } | null>(null)
// Plan 047, PR 2: bei mehreren angehaengten Fotos eine bewusste Wahl statt eines stillschweigenden
// Vorgehens -- 'carousel' entspricht dem seit PR 0 bereits funktionierenden Weg (jedes Foto bleibt
// eine eigene post_media-Zeile), 'layout' fuegt sie zusammen (PhotoArrangement).
const photoMode = ref<'carousel' | 'layout'>('carousel')
// Nur zwei Gruppen in der Dropdown-Liste: System- und eigene Profile sind beides "Stil" (der
// Unterschied ist fuer die Auswahl selbst nicht relevant), Personas bleiben separat.
const PROFILE_GROUPS = [
  { label: 'Stil', kinds: ['system', 'custom'] as const },
  { label: 'Personas', kinds: ['persona'] as const },
] as const
const profileGroups = computed(() => PROFILE_GROUPS.map((group) => ({ label: group.label, items: group.kinds.flatMap((kind) => profiles.value.filter((profile) => profile.kind === kind)) })).filter((group) => group.items.length))
const profileSelectGroups = computed(() => profileGroups.value.map((group) => ({ label: group.label, items: group.items.map((profile) => ({ value: profile.id ?? profile.slug, label: profile.name, description: profile.description })) })))
const communicationGoal = ref('inform')
// Die Erfassung bleibt bewusst ein einziges, freies Feld. Erst an der API-Grenze wird der Text
// in begrenzte Beobachtungen zerlegt; so bleibt die Faktenbindung erhalten, ohne Menschen in ein
// Datenmodell hineinzuzwingen, bevor sie ihren Beitrag überhaupt formuliert haben.
const contentText = ref('')
const additionalMediaAssetIds = ref<string[]>([])
const serverDraftId = ref<string | null>(null)
const draftSaveState = ref<'idle' | 'saving' | 'saved' | 'error'>('idle')
const scopeKey = computed(() => draftScopeKey(scope.value))
const draftKey = computed(() => session.value && scope.value?.organizationId ? textDraftKey(session.value.userId, scope.value) : null)
let restoringDraft = false
// Stand, den der Server kennt oder der beim Oeffnen vorgegeben war; null bei ungesicherten Eingaben.
let savedPayload: string | null = null
const scopeRuns = useLatestRequest()
let isCurrentScope = scopeRuns.begin()
let draftSaveTimer: ReturnType<typeof setTimeout> | undefined
let serverDraftSaveChain: Promise<void> = Promise.resolve()
let latestServerDraftSave = 0
// Nach dem Einreichen gehoert der Formularinhalt zum Beitrag. Die Speicherung beim Verlassen der
// Seite legte ihn sonst unter einer neuen ID erneut als Entwurf an -- jeder eingereichte Beitrag
// hinterliess einen verwaisten Entwurf in /beitraege.
let isAccepted = false
// Ein hier angeforderter Vorschlag geht auf der Beitragsseite auf, sobald er fertig ist. Ein Vorschlag, der
// beim Oeffnen schon fertig war, wartet auf einen Klick: Ein Link allein legt keinen Beitrag an.
let requestedCandidateIds: string[] = []
const isOpening = ref(false)
// Beim Neuschreiben eines Beitrags bestimmt dessen Sitzung Anlass, Stil und Kanaele: Hier zaehlt nur der Wunsch.
const isRewriting = ref(false)
// Die Plattformen stehen nur dann offen im Formular, wenn die Gruppe keine Vorgabe hat; sonst unter
// "Mehr einstellen". Einmal je Laden entschieden, damit die Auswahl beim Antippen nicht wegspringt.
const asksForPlatforms = ref(false)
const settingsOpen = ref(false)

function sourceMaterial() { return { facts: { ...occasionFacts.value }, observations: splitObservations(contentText.value.trim()), quotes: [] } }
// Ein neuer Beitrag beginnt immer leer. Sobald etwas darin steht, soll Neuladen oder "Zurueck" ihn
// wiederfinden. Nur die Adresse wechselt: Eine Navigation baute die Seite neu auf (key: fullPath).
let startsEmpty = false
function rememberInAddress() {
  if (!startsEmpty || restoringDraft || !hasDraftContent()) return
  startsEmpty = false
  window.history.replaceState({ ...window.history.state, current: '/erstellen?weiter=1' }, '', '/erstellen?weiter=1')
}
function persistDraft() {
  if (restoringDraft || !import.meta.client || !draftKey.value) return
  deviceStorage().setItem(draftKey.value, JSON.stringify({ ...draftPayload(), serverDraftId: serverDraftId.value, synced: !draftChanged() }))
}
function clearDraft() { if (import.meta.client && draftKey.value) deviceStorage().removeItem(draftKey.value) }
function draftPayload() {
  // Die persistierte Vertragsform bleibt vorerst kompatibel zu bestehenden Entwürfen. Das UI
  // schreibt nur noch den Rohtext in observation; die früheren Spezialfelder bleiben leer.
  return { communicationGoal: communicationGoal.value, factsText: '', observation: contentText.value, selectedProfile: selectedProfile.value, temperature: TEXT_GENERATION_DEFAULT_TEMPERATURE, selectedPlatforms: selectedPlatforms.value, maxCharactersOverride: String(maxCharactersOverride.value), ...occasionReference(occasion.value) }
}
function draftChanged() { return JSON.stringify(draftPayload()) !== savedPayload }
function hasDraftContent() {
  const payload = draftPayload()
  return Boolean(payload.observation.trim() || payload.communicationGoal !== 'inform' || payload.selectedProfile !== DEFAULT_TEXT_WORKSHOP_PROFILE || payload.selectedPlatforms.length || payload.maxCharactersOverride.trim())
}
async function saveServerDraft({ required = false }: { required?: boolean } = {}): Promise<boolean> {
  if (draftSaveTimer) { clearTimeout(draftSaveTimer); draftSaveTimer = undefined }
  // Ein bloss geoeffneter Termin-Link legt beim Verlassen keinen Entwurf an; zum
  // Erzeugen reicht er als Inhalt.
  const hasContent = hasDraftContent() || (required && occasion.value !== null)
  if (isAccepted || restoringDraft || !scope.value?.organizationId || !hasContent) return false
  if (!required && !draftChanged()) return false
  // Die ID gehoert sofort in den lokalen Stand: ein Neuladen vor der Antwort legte sonst einen zweiten Entwurf an.
  if (!serverDraftId.value) { serverDraftId.value = crypto.randomUUID(); persistDraft() }
  const draftId = serverDraftId.value
  const storedKey = draftKey.value
  const { organizationId, departmentId, teamId } = scope.value
  const payload = draftPayload()
  const saveNumber = ++latestServerDraftSave
  draftSaveState.value = 'saving'
  // Capture ID, scope and payload before queuing. Debounced and candidate-triggered
  // saves all use this one chain, so an older request can never finish after a newer payload and
  // overwrite it on the server.
  const queuedSave = serverDraftSaveChain.then(async () => {
    try {
      await api.request(`/v1/text-workshop/drafts/${draftId}`, { method: 'PUT', body: { organizationId, departmentId, teamId, payload } }, z.object({ draft: z.object({ id: z.string() }) }))
      if (serverDraftId.value === draftId) { savedPayload = JSON.stringify(payload); persistDraft(); if (saveNumber === latestServerDraftSave) draftSaveState.value = 'saved' }
      // Inzwischen ist eine andere Gruppe gewaehlt: der Stand der vorherigen ist trotzdem gesichert.
      else if (storedKey) markDraftSynced(storedKey, draftId, payload)
      return true
    } catch {
      if (serverDraftId.value === draftId && saveNumber === latestServerDraftSave) {
        draftSaveState.value = 'error'
      }
      // A required save aborts the next action even when a newer best-effort save is queued.
      // Keep its failure visible; otherwise the action would appear to do nothing.
      if (required) notice.value = 'Der Entwurf konnte gerade nicht gespeichert werden. Deine Eingaben bleiben lokal erhalten.'
      return false
    }
  })
  // Keep the queue usable after a failed best-effort save while returning this request's result
  // to callers that must not continue without a durable server draft.
  serverDraftSaveChain = queuedSave.then(() => undefined)
  return queuedSave
}
function queueServerDraftSave() {
  if (isAccepted || restoringDraft || !hasDraftContent()) return
  if (draftSaveTimer) clearTimeout(draftSaveTimer)
  draftSaveTimer = setTimeout(() => { void saveServerDraft() }, 900)
}
async function applyDraft({ serverDraftId: id, payload, synced }: RestorableTextWorkshopDraft) {
  const isLatest = isCurrentScope
  await applyOccasion(payload)
  if (!isLatest()) return
  serverDraftId.value = id
  communicationGoal.value = payload.communicationGoal; contentText.value = [payload.factsText, payload.observation].filter(Boolean).join('\n'); selectedProfile.value = payload.selectedProfile; maxCharactersOverride.value = payload.maxCharactersOverride
  // Nur uebernehmen, was laut der zuletzt geladenen Verfuegbarkeit noch anhakbar ist -- ein Kanal
  // kann seit dem letzten Entwurf entfernt worden sein.
  if (synced || payload.selectedPlatforms.length) selectedPlatforms.value = resolveExclusivePlatforms(payload.selectedPlatforms.filter((platform) => platforms.value.some((entry) => entry.platform === platform && entry.available)))
}
// true: der wiederhergestellte Stand enthaelt Eingaben, die der Server noch nicht hat.
async function restoreDraft(): Promise<boolean> {
  const raw = import.meta.client && draftKey.value ? deviceStorage().getItem(draftKey.value) : null
  if (!raw) return false
  const isLatest = isCurrentScope
  try {
    const draft = await resolveStoredDraft(raw, fetchServerDraft)
    if (!isLatest()) return false
    if (!draft) { clearDraft(); return false }
    await applyDraft(draft)
    return !draft.synced
  } catch { if (isLatest()) clearDraft(); return false }
}
function finishRestoring(hasUnsavedInput: boolean) {
  savedPayload = hasUnsavedInput ? null : JSON.stringify(draftPayload())
  restoringDraft = false
  asksForPlatforms.value = !selectedPlatforms.value.length
}
watch([communicationGoal, contentText, selectedProfile, selectedPlatforms, maxCharactersOverride, occasion], () => { rememberInAddress(); persistDraft(); queueServerDraftSave() }, { flush: 'sync', deep: true })
watch(() => `${session.value?.userId ?? ''}:${scope.value?.organizationId ?? ''}:${scopeKey.value}`, async () => { restoringDraft = true; isCurrentScope = scopeRuns.begin(); const isLatest = isCurrentScope; isAccepted = false; sessionId.value = null; candidate.value = null; serverDraftId.value = null; profiles.value = []; communicationGoal.value = 'inform'; selectedProfile.value = DEFAULT_TEXT_WORKSHOP_PROFILE; contentText.value = ''; additionalMediaAssetIds.value = []; requestedCandidateIds = []; submitting.value = false; isOpening.value = false; isRewriting.value = false; platforms.value = []; selectedPlatforms.value = []; maxCharactersOverride.value = ''; mediaAssetIds.value = []; composedPhotoPreview.value = null; photoMode.value = 'carousel'; clearOccasion(); await Promise.all([loadProfiles(), loadPlatformAvailability()]); if (!isLatest()) return; const hasUnsavedInput = await restoreDraft(); if (isLatest()) finishRestoring(hasUnsavedInput) })

async function loadProfiles() {
  if (!scope.value?.organizationId) return
  const isLatest = isCurrentScope
  try {
    const response = await api.request('/v1/content-style-profiles', { query: { organizationId: scope.value.organizationId, departmentId: scope.value.departmentId ?? undefined, teamId: scope.value.teamId ?? undefined } }, z.object({ profiles: z.array(z.object({ id: z.string().nullable(), slug: z.string(), kind: z.enum(['system', 'persona', 'custom']), name: z.string(), description: z.string() }).passthrough()) }))
    if (isLatest()) profiles.value = response.profiles
  } catch { if (isLatest()) notice.value = 'Die Stile konnten nicht geladen werden.' }
}

async function loadPlatformAvailability() {
  if (!scope.value?.organizationId) return
  const isLatest = isCurrentScope
  try {
    const response = await api.request('/v1/text-generation-platforms', { query: { organizationId: scope.value.organizationId, departmentId: scope.value.departmentId ?? undefined, teamId: scope.value.teamId ?? undefined } }, z.array(TextGenerationPlatformAvailabilitySchema))
    if (!isLatest()) return
    platforms.value = response
    // Plan 044, PR 1 Step 3: keine Plattform ist ab Werk vorausgewaehlt -- angehakt wird nur, was
    // der Verein/die Abteilung als eigene Vorgabe gesetzt hat (isDefault, bereits mit der
    // Verfuegbarkeit geschnitten). Ohne Vorgabe startet die Auswahl leer.
    selectedPlatforms.value = resolveExclusivePlatforms(response.filter((entry) => entry.isDefault).map((entry) => entry.platform))
  } catch { if (isLatest()) notice.value = 'Die Plattformen konnten nicht geladen werden.' }
}
// Nur pending/generating gelten als unfertig -- ready/accepted/failed sowie die von
// GenerationCandidateStatusSchema ebenfalls vorgesehenen abandoned/expired sind damit automatisch
// terminal, ohne dass diese Liste bei einem neuen Statuswert nachgezogen werden muss.
function hasUnfinishedCandidate(): boolean {
  return candidate.value !== null && (candidate.value.status === 'pending' || candidate.value.status === 'generating')
}
// Derselbe 4s-Poll wie plattform-admin/vision-vergleich.vue: nur so erfaehrt die Seite, dass der Worker fertig ist.
const { refresh: refreshSession, ensurePolling } = usePolling(async () => {
  const requestedSessionId = sessionId.value
  if (!requestedSessionId) return
  const response = await api.request(`/v1/text-workshop/sessions/${requestedSessionId}`, {}, z.object({ session: CompositionSessionDraftSchema, candidates: z.array(CandidateSchema) }))
  // Ein Bereichswechsel oder eine neue Generierung ersetzt die Sitzung, waehrend diese Anfrage noch
  // laeuft. Ihre Antwort schriebe sonst den alten Kandidaten zurueck -- bei ausgeblendeter
  // Kandidatenansicht, ohne Erzeugen-Aktion und mit weiterlaufendem Poll.
  if (sessionId.value !== requestedSessionId) return
  candidate.value = response.candidates[0] ?? null
}, hasUnfinishedCandidate)
async function loadExistingSession(id: string) {
  try {
    sessionId.value = id
    await refreshSession()
  } catch {
    sessionId.value = null
    candidate.value = null
    notice.value = 'Der Vorschlag konnte nicht geladen werden.'
  }
}
async function fetchServerDraft(draftId: string) { return (await api.request(`/v1/text-workshop/drafts/${draftId}`, {}, z.object({ draft: TextWorkshopDraftRowSchema }))).draft }
async function loadServerDraft(draftId: string) {
  const isLatest = isCurrentScope
  try {
    const draft = await fetchServerDraft(draftId)
    if (isLatest()) await applyDraft({ serverDraftId: draft.id, synced: true, payload: draft.payload })
  } catch { if (isLatest()) notice.value = 'Der Entwurf konnte nicht geladen werden.' }
}
// Wiedereinstieg aus der Beitraege-Liste (?postId=...): laedt die zum Beitrag gehoerende
// composition_session inklusive letztem Kandidaten und befuellt das Formular exakt wie im Entwurf
// gespeichert. Derselbe restoringDraft-Schutz wie bei restoreDraft()/dem Scope-Wechsel oben und aus
// demselben Grund -- der persistDraft-Watcher laeuft mit flush: 'sync' vor jeder einzelnen der
// folgenden Zuweisungen.
async function loadDraftFromPost(postId: string) {
  const isLatest = isCurrentScope
  try {
    const response = await api.request('/v1/text-workshop/sessions', { query: { postId } }, z.object({ session: CompositionSessionDraftSchema, candidates: z.array(CandidateSchema) }))
    if (!isLatest()) return
    const { session: draftSession, candidates } = response
    communicationGoal.value = draftSession.communication_goal
    // Mit Anlass stammen die Fakten aus der Quelle und erscheinen wieder in dessen Karte, nicht im Text.
    const linked = { fixtureId: draftSession.fixture_id ?? undefined, clubEventId: draftSession.club_event_id ?? undefined }
    await applyOccasion(linked)
    if (!isLatest()) return
    contentText.value = [
      // Laedt der Anlass nicht (anderer Bereich, Netzfehler), bleiben die Fakten als Text erhalten.
      ...(occasion.value ? [] : Object.entries(draftSession.source_material.facts).map(([key, value]) => `${key}: ${value}`)),
      ...draftSession.source_material.observations,
      ...draftSession.source_material.quotes.map((quote) => quote.text),
    ].join('\n')
    selectedProfile.value = draftSession.style_profile_id ?? draftSession.style_profile_snapshot.slug ?? DEFAULT_TEXT_WORKSHOP_PROFILE
    // Derselbe Filter wie in applyDraft(): ein Kanal kann seither entfernt worden sein.
    selectedPlatforms.value = resolveExclusivePlatforms(draftSession.target_platforms.filter((platform) => platforms.value.some((entry) => entry.platform === platform && entry.available)))
    // max_characters bewusst NICHT vorbefuellt: die Spalte traegt den nach Minimumbildung mit den
    // gewaehlten Plattformen aufgeloesten Wert (routes/textWorkshop.ts), nicht zwingend eine eigene
    // Obergrenze, die die Person tatsaechlich eingetragen hatte -- eine Vorbefuellung wuerde hier
    // faelschlich eine eigene Grenze vortaeuschen, die nie gesetzt wurde.
    sessionId.value = draftSession.id
    isRewriting.value = true
    candidate.value = candidates[0] ?? null
    ensurePolling()
  } catch {
    if (isLatest()) notice.value = 'Der bisherige Bearbeitungsstand konnte nicht geladen werden. Du kannst hier einen neuen Entwurf beginnen.'
  }
}
function parsedMaxCharactersOverride(): number | undefined | 'invalid' {
  const value = optionalNumber(maxCharactersOverride.value)
  if (value === null) return undefined
  const parsed = MaxCharactersSchema.safeParse(value)
  return parsed.success ? parsed.data : 'invalid'
}
async function createCandidate() {
  if (!scope.value?.organizationId) { notice.value = 'Bitte wähle einen Verein.'; return }
  if (!contentText.value.trim() && !Object.keys(occasionFacts.value).length) { notice.value = 'Schreibe kurz, worum es in deinem Beitrag geht.'; return }
  // maxlength begrenzt nur das Tippen -- ein wiederaufgenommener Beitrag kann laenger sein.
  if (contentText.value.length > CONTENT_TEXT_MAX_LENGTH) { notice.value = `Der Text darf höchstens ${CONTENT_TEXT_MAX_LENGTH.toLocaleString('de-DE')} Zeichen lang sein. Bitte kürze ihn.`; return }
  if (!selectedPlatforms.value.length) { asksForPlatforms.value = true; notice.value = 'Wähle, wo der Beitrag erscheinen soll.'; return }
  const maxCharacters = parsedMaxCharactersOverride()
  if (maxCharacters === 'invalid') { settingsOpen.value = true; notice.value = 'Die Länge muss zwischen 100 und 10.000 Zeichen liegen.'; return }
  // Beide Anhang-Komponenten deckeln nur ihren eigenen Zustand auf 10 (siehe deren max-Props unten)
  // -- bei parallelen Uploads in beiden koennen die fertigen Arrays zusammen trotzdem mehr als 10
  // IDs enthalten. Die API weist das mit derselben Grenze zurueck; hier vorher abfangen statt eine
  // verwirrende 422 abzuwarten.
  if (mediaAssetIds.value.length + additionalMediaAssetIds.value.length > 10) { notice.value = 'Insgesamt sind höchstens 10 Medienanhänge erlaubt. Bitte entferne einige.'; return }
  submitting.value = true; notice.value = ''; const isLatest = isCurrentScope
  try {
    if (!(await saveServerDraft({ required: true })) || !isLatest()) return
    const selected = profiles.value.find((profile) => (profile.id ?? profile.slug) === selectedProfile.value)
    if (!selected) { selectedProfile.value = DEFAULT_TEXT_WORKSHOP_PROFILE; notice.value = 'Den gewählten Stil gibt es nicht mehr. Versuche es noch einmal oder wähle unter „Mehr einstellen“ einen anderen.'; return }
    const profileChoice = selected.kind === 'custom' ? { styleProfileId: selected.id } : selected.kind === 'persona' ? { personaSlug: selected.slug } : { systemStyleProfileSlug: selected.slug }
    const created = await api.request('/v1/text-workshop/sessions', {
      method: 'POST',
      body: {
        organizationId: scope.value.organizationId, departmentId: scope.value.departmentId, teamId: scope.value.teamId, communicationGoal: communicationGoal.value, requestedFormats: ['text_post'],
        mediaAssetIds: [...mediaAssetIds.value, ...additionalMediaAssetIds.value],
        ...profileChoice, sourceMaterial: sourceMaterial(), targetPlatforms: selectedPlatforms.value, ...occasionReference(occasion.value),
        // Ein weiterer Kandidat der serverseitigen Minimumbildung, keine Ueberschreibung -- die
        // gewaehlten Plattformen bleiben die verbindliche Obergrenze (routes/textWorkshop.ts).
        ...(maxCharacters !== undefined ? { maxCharacters } : {}),
      },
    }, z.object({ sessionId: UuidSchema, candidateIds: z.array(UuidSchema).min(1) }))
    // Paket 046: eine Anfrage kann mehrere Kandidaten gleichzeitig erzeugen (Ensemble-Groesse, vom
    // Plattform-Admin konfiguriert). Diese Seite zeigt bis zur eigenen Mehrfachauswahl-UI weiterhin
    // nur den ersten -- refreshSession() unten holt ohnehin die ganze Runde nach.
    if (!isLatest()) return; sessionId.value = created.sessionId; candidate.value = { id: created.candidateIds[0]!, status: 'pending', generated_content: null, failure_code: null, triggered_by: 'member' }; requestedCandidateIds = created.candidateIds
    await refreshSession().catch(() => undefined)
  } catch (error) {
    if (!isLatest()) return; const code = error instanceof ApiRequestError ? error.code : ''
    if (code === 'platform_not_available') {
      await loadPlatformAvailability()
      asksForPlatforms.value = true
      notice.value = 'Eine gewählte Plattform ist nicht mehr verfügbar. Bitte wähle neu.'
    } else if (code === 'platform_combination_not_allowed') {
      notice.value = '„Nur Text" lässt sich nicht mit anderen Plattformen kombinieren.'
    } else if (code === 'media_asset_not_reviewed' || code === 'media_asset_not_ready' || code === 'media_asset_not_found') {
      // Die Personen-Pruefung wurde ungueltig, seit PhotoAttachment sie abgeschlossen hat (z. B.
      // eine Markierung wurde in einem anderen Tab geaendert) -- der Trigger in Migration
      // 2026081802 setzt people_reviewed_at in genau diesem Fall automatisch zurueck. Die Antwort
      // nennt nicht, welches der angehaengten Fotos betroffen ist, deshalb werden alle zurueckgesetzt.
      mediaAssetIds.value = []
      composedPhotoPreview.value = null
      photoMode.value = 'carousel'
      notice.value = 'Die Personen-Prüfung eines angehängten Fotos ist nicht mehr aktuell. Bitte die Fotos erneut prüfen.'
    } else if (code === 'fixture_not_found_in_department' || code === 'event_not_found_in_department') {
      clearOccasion()
      notice.value = 'Der Termin gehört nicht mehr zu diesem Bereich und wurde entfernt. Bitte versuche es noch einmal.'
    } else if (code === 'no_active_text_provider') {
      notice.value = 'Für euren Verein ist noch keine KI eingerichtet. Bitte wende dich an die Vereinsverwaltung.'
    } else {
      notice.value = 'Der Beitrag konnte nicht geschrieben werden. Bitte versuche es noch einmal.'
    }
  } finally { submitting.value = false }
}
async function acceptCandidate() {
  if (!candidate.value) return
  const isLatest = isCurrentScope
  submitting.value = true; isOpening.value = true; notice.value = ''
  try {
    if (hasDraftContent() && !(await saveServerDraft({ required: true }))) return
    if (!isLatest()) return
    const draft = { key: draftKey.value, id: serverDraftId.value }
    const accepted = await api.request(`/v1/text-workshop/candidates/${candidate.value.id}/accept`, { method: 'POST', body: serverDraftId.value ? { draftId: serverDraftId.value } : {} }, z.object({ postId: UuidSchema }))
    // Wer inzwischen weitergegangen ist, bleibt dort. Den Beitrag gibt es trotzdem, also faellt nur sein
    // eigener Entwurf weg, nicht ein seither begonnener.
    if (!isLatest()) { if (draft.key && draft.id && deviceStorage().getItem(draft.key)?.includes(draft.id)) deviceStorage().removeItem(draft.key); return }
    // Einreichen geschieht auf der Beitragsseite, wo der Beitrag so zu sehen ist, wie er erscheint.
    isAccepted = true
    clearDraft()
    serverDraftId.value = null
    await navigateTo(`/beitraege/${accepted.postId}`)
  } catch (error) {
    if (isLatest()) notice.value = error instanceof ApiRequestError && error.code === 'text_changed_by_person' ? 'Jemand hat den Text des Beitrags inzwischen von Hand geändert. Der Vorschlag ersetzt ihn deshalb nicht.' : 'Der Beitrag konnte nicht geöffnet werden. Bitte versuche es noch einmal.'
  } finally { if (isLatest()) { submitting.value = false; isOpening.value = isAccepted } }
}
// 'accepted' wird seit dem Wiedereinstieg per postId erreichbar: der zuletzt uebernommene
// Kandidat einer wiedereroeffneten Sitzung traegt diesen Status, zeigt aber denselben fertigen
// Text wie 'ready'.
const candidateFinished = computed(() => candidate.value?.status === 'ready' || candidate.value?.status === 'accepted')
// Alle Endzustaende ohne fertigen Text, passend zu hasUnfinishedCandidate().
const candidateErrored = computed(() => candidate.value?.status === 'failed' || candidate.value?.status === 'abandoned' || candidate.value?.status === 'expired')
watch(() => candidate.value?.status, () => {
  if (!opensItself(candidate.value, requestedCandidateIds)) return
  requestedCandidateIds = []
  void acceptCandidate()
})
async function reviseCandidate(revisionInstruction: string) {
  if (!sessionId.value || !revisionInstruction) return
  const isLatest = isCurrentScope
  submitting.value = true; notice.value = ''
  try {
    const created = await api.request(`/v1/text-workshop/sessions/${sessionId.value}/generations`, { method: 'POST', body: { generationIntent: 'revise', revisionInstruction } }, z.object({ sessionId: UuidSchema, candidateIds: z.array(UuidSchema).min(1) }))
    if (!isLatest()) return
    candidate.value = { id: created.candidateIds[0]!, status: 'pending', generated_content: null, failure_code: null, triggered_by: 'member' }; requestedCandidateIds = created.candidateIds
    await refreshSession().catch(() => undefined)
  } catch { if (isLatest()) notice.value = 'Der Beitrag konnte nicht neu geschrieben werden. Bitte versuche es noch einmal.' } finally { if (isLatest()) submitting.value = false }
}
// Dieselbe restoringDraft-Klammer wie im Scope-Wechsel oben, und aus demselben Grund:
// loadPlatformAvailability() schreibt selectedPlatforms, der persistDraft-Watcher laeuft mit
// flush: 'sync' also noch VOR restoreDraft() -- und legte den noch leeren Formularzustand ueber den
// gespeicherten Entwurf. Nach jedem Neuladen war das getippte Quellmaterial damit still verloren
// (Review von Paket 044 PR 1; bestand schon vorher, faellt hier nur an derselben Zeile auf).
// Nur fuer den Scope gueltig, mit dem die Seite geladen wurde -- ein Foto aus dem mediaAssetId-Link
// gehoert zu genau diesem Bereich. Der Scope-Wechsel-Watcher oben remountet PhotoAttachmentList per
// :key, ohne resumeMediaAssetId (siehe unten) neu auszuwerten; ohne diesen Vergleich wuerde jeder
// Scope-Wechsel erneut versuchen, dasselbe (dann falsch-bereichte) Foto zu laden.
const resumeMediaAssetScopeKey = `${scope.value?.organizationId ?? ''}:${scopeKey.value}`
restoringDraft = true
const isInitialScope = isCurrentScope
let hasUnsavedInput = false
await Promise.all([loadProfiles(), loadPlatformAvailability()])
const resumePostId = UuidSchema.safeParse(route.query.postId)
const resumeDraftId = UuidSchema.safeParse(route.query.draftId)
const resumeSessionId = UuidSchema.safeParse(route.query.sessionId)
const resumeMediaAssetId = UuidSchema.safeParse(route.query.mediaAssetId)
const linkedOccasion = occasionReferenceFromQuery(route.query)
if (resumeDraftId.success) await loadServerDraft(resumeDraftId.data)
else if (resumePostId.success) await loadDraftFromPost(resumePostId.data)
else if (resumeSessionId.success) await loadExistingSession(resumeSessionId.data)
else if (resumeMediaAssetId.success) { /* PhotoAttachmentList fuellt sich selbst ueber initial-media-asset-ids */ }
else if (linkedOccasion && linkedOccasion !== 'invalid') {
  startsEmpty = true
  // Ein neuer Beitrag zum Termin aus Kalender oder Anlassvorschlag, kein Wiederaufnehmen des letzten Entwurfs.
  await applyOccasion(linkedOccasion)
  if (occasion.value) communicationGoal.value = occasion.value.suggestedGoal
} else if (route.query.neu === undefined) {
  if (linkedOccasion === 'invalid' || route.query.postId !== undefined || route.query.draftId !== undefined || route.query.sessionId !== undefined || route.query.mediaAssetId !== undefined) notice.value = 'Der Link zum Entwurf ist ungültig.'
  hasUnsavedInput = await restoreDraft()
  if (route.query.weiter !== undefined && !contentText.value && !occasion.value) notice.value = 'Der angefangene Beitrag ist nicht mehr da. Du kannst hier neu beginnen.'
} else startsEmpty = true
if (isInitialScope()) finishRestoring(hasUnsavedInput)
const isWriting = computed(() => isOpening.value || (sessionId.value !== null && hasUnfinishedCandidate()))
const title = computed(() => isRewriting.value ? 'Beitrag überarbeiten' : candidateFinished.value && !isWriting.value ? 'Dein Vorschlag ist fertig' : occasion.value?.label ?? 'Neuer Beitrag')
// Ab hier oeffnet sich kein Vorschlag mehr von selbst: Die Person ist schon auf dem Weg woandershin.
function stopOpening() { requestedCandidateIds = []; isCurrentScope = scopeRuns.begin() }
onBeforeRouteLeave(async () => { stopOpening(); await saveServerDraft() })
// Zurueck zur Wahl des Anlasses bleibt auf derselben Seite, nur die Adresse wechselt.
onBeforeRouteUpdate(stopOpening)
onBeforeUnmount(() => { if (hasDraftContent()) void saveServerDraft() })
</script>

<template>
  <div>
    <PageHeader :title="title" :back-to="isRewriting ? `/beitraege/${route.query.postId}` : '/erstellen'" :back-label="isRewriting ? 'Zurück zum Beitrag' : 'Anderer Anlass'" />
    <p v-if="isWriting" role="status" class="card flex items-center gap-3 p-5 text-sm sm:p-7"><LoaderCircle class="shrink-0 animate-spin" :size="18" /> Dein Beitrag wird geschrieben. Er öffnet sich von selbst, sobald er fertig ist.</p>
    <PostSuggestion v-else-if="candidateFinished || isRewriting" :candidate="candidate" :can-open="candidate?.status === 'ready' || (candidateFinished && !isRewriting)" :disabled="submitting" @accept="acceptCandidate" @revise="reviseCandidate" />
    <!-- v-show statt v-if: Schlaegt das Schreiben fehl, sind Fotos und Eingaben noch da. -->
    <div v-show="!isWriting && !candidateFinished && !isRewriting" class="grid gap-4">
      <TextWorkshopOccasion v-if="occasion" :occasion="occasion" :timezone="organizationTimezone" @remove="clearOccasion" />
      <section class="card grid gap-6 p-5 sm:p-7">
        <div>
          <UiTextarea v-model="contentText" :label="occasion ? 'Was möchtest du dazu erzählen? (freiwillig)' : 'Was möchtest du erzählen?'" class="[&_textarea]:min-h-36" :maxlength="CONTENT_TEXT_MAX_LENGTH" placeholder="Ein paar Sätze oder Stichworte reichen." />
          <p class="mt-1 text-xs text-muted-foreground">{{ draftSaveState === 'saved' ? 'Als Entwurf gespeichert.' : draftSaveState === 'error' ? 'Nur auf diesem Gerät gespeichert.' : 'Wird beim Schreiben als Entwurf gespeichert.' }}</p>
        </div>
        <fieldset v-if="scope?.organizationId">
          <legend class="mb-2 text-sm font-semibold">Bild (freiwillig)</legend>
          <PhotoAttachmentList v-if="!composedPhotoPreview && additionalMediaAssetIds.length < 10" :key="`${scope.organizationId}:${scopeKey}`" v-model:media-asset-ids="mediaAssetIds" :organization-id="scope.organizationId" :department-id="scope.departmentId" :team-id="scope.teamId" :max="10 - additionalMediaAssetIds.length" :initial-media-asset-ids="resumeMediaAssetId.success && `${scope.organizationId}:${scopeKey}` === resumeMediaAssetScopeKey ? [resumeMediaAssetId.data] : undefined" />
          <PhotoArrangement v-if="scope.departmentId" :key="`layout:${scope.organizationId}:${scopeKey}`" v-model:media-asset-ids="mediaAssetIds" v-model:composed-preview="composedPhotoPreview" v-model:mode="photoMode" class="mt-4" :organization-id="scope.organizationId" :department-id="scope.departmentId" :team-id="scope.teamId" />
          <p class="mt-2 text-xs text-muted-foreground">Bilder gehen nicht an die KI.</p>
        </fieldset>
        <PlatformChoice v-if="asksForPlatforms" v-model="selectedPlatforms" :platforms="platforms" />
        <PostComposerSettings v-model:open="settingsOpen" v-model:goal="communicationGoal" v-model:profile="selectedProfile" v-model:max-characters="maxCharactersOverride" :profile-groups="profileSelectGroups">
          <PlatformChoice v-if="!asksForPlatforms" v-model="selectedPlatforms" :platforms="platforms" />
          <MediaAttachmentUpload v-if="scope?.organizationId" :key="`other-media:${scope.organizationId}:${scopeKey}`" v-model="additionalMediaAssetIds" :organization-id="scope.organizationId" :department-id="scope.departmentId" :team-id="scope.teamId" :max="10 - mediaAssetIds.length" :allow-images="false" review-videos />
        </PostComposerSettings>
        <div><ShadcnButton class="min-h-11" :disabled="submitting" @click="createCandidate">Beitrag schreiben lassen</ShadcnButton></div>
      </section>
    </div>
    <p v-if="candidateErrored && !isWriting && !notice" role="alert" class="mt-4 text-sm text-destructive">Das Schreiben hat nicht geklappt. Bitte versuche es noch einmal.</p>
    <p v-if="notice" role="alert" class="mt-4 text-sm text-destructive">{{ notice }}</p>
  </div>
</template>
