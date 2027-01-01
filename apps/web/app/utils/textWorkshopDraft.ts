import { SocialPlatformSchema, SourceMaterialSchema, UuidSchema, type TextWorkshopDraftRowSchema } from '@vereinsfunk/contracts'
import { z } from 'zod'
import { ApiRequestError } from './apiClient'
import { deviceStorage, deviceStorageLoadFailed, type DeviceStorage } from './deviceStorage'

// Geteilt von refreshSession() und loadDraftFromPost() (Wiedereinstieg aus der Beitraege-Liste) --
// dieselbe Kandidaten-Antwortform, einmal benannt statt zweimal inline dupliziert.
export const CandidateSchema = z.object({ id: z.string(), status: z.string(), generated_content: z.object({ headline: z.string(), caption: z.string(), hashtags: z.array(z.string()), verifiedFacts: z.array(z.string()), missingFacts: z.array(z.string()) }).nullable(), failure_code: z.string().nullable(), triggered_by: z.enum(['member', 'automatic_recovery']) })
export type Candidate = z.infer<typeof CandidateSchema>
/**
 * Oeffnet sich der Vorschlag ohne Klick? Nur ein hier angeforderter. Dieselben Angaben fuehren zur selben
 * Sitzung: Gibt es den Beitrag schon ('accepted'), geht er auf; eine nie uebernommene Ueberarbeitung wartet
 * auf einen Klick, denn sie ersetzte den Text des Beitrags.
 */
export function opensItself(candidate: Pick<Candidate, 'id' | 'status'> | null, requestedIds: readonly string[]): boolean {
  if (!candidate || !requestedIds.length) return false
  return candidate.status === 'accepted' || (candidate.status === 'ready' && requestedIds.includes(candidate.id))
}
// Fuer den Wiedereinstieg per postId (GET /v1/text-workshop/sessions?postId=): style_profile_snapshot
// traegt bei Personas/Systemprofilen zusaetzlich zu StyleProfileSnapshotSchema ein "slug"-Feld
// (services/textGenerationSessions.ts), das der exportierte Vertrag nicht kennt -- deshalb hier lose statt importiert.
export const CompositionSessionDraftSchema = z.object({
  id: z.string(), communication_goal: z.string(), source_material: SourceMaterialSchema,
  style_profile_id: z.string().nullable(), style_profile_snapshot: z.object({ slug: z.string().optional() }).passthrough(),
  target_platforms: z.array(SocialPlatformSchema),
  fixture_id: UuidSchema.nullable().optional(), club_event_id: UuidSchema.nullable().optional(),
})

const StoredDraftSchema = z.object({
  communicationGoal: z.string(), contentText: z.string().optional(), factsText: z.string().default(''), observation: z.string().default(''),
  selectedProfile: z.string(), selectedPlatforms: z.array(SocialPlatformSchema).default([]), maxCharactersOverride: z.string().default(''),
  fixtureId: UuidSchema.optional(), clubEventId: UuidSchema.optional(),
  serverDraftId: UuidSchema.nullable().default(null), synced: z.boolean().default(false),
})
type StoredDraft = z.infer<typeof StoredDraftSchema>
export type RestorableTextWorkshopDraft = Pick<StoredDraft, 'serverDraftId' | 'synced'> & { payload: Omit<StoredDraft, 'serverDraftId' | 'synced' | 'contentText'> }

type DraftScope = { departmentId: string | null; teamId: string | null }
export function draftScopeKey(scope: DraftScope | null): string {
  return scope?.teamId ? `${scope.departmentId}:${scope.teamId}` : scope?.departmentId ?? 'org'
}
/** Ablage des angefangenen Beitrags im Browser, je Person und Gruppe. */
export function textDraftKey(userId: string, scope: DraftScope & { organizationId: string }): string {
  return `vf:text-draft:${userId}:${scope.organizationId}:${draftScopeKey(scope)}`
}

/** Der angefangene Text im Browser; leer, wenn es nichts weiterzuschreiben gibt. */
export function storedDraftText(raw: string | null): string {
  try {
    const { contentText, observation } = StoredDraftSchema.parse(JSON.parse(raw ?? ''))
    return (contentText ?? observation).trim()
  } catch {
    return ''
  }
}

/** Merkt im Browser, dass der Server genau diesen Stand hat. Ein inzwischen geaenderter bleibt ungesichert. */
export function markDraftSynced(key: string, serverDraftId: string, payload: object): void {
  if (deviceStorage().getItem(key) !== JSON.stringify({ ...payload, serverDraftId, synced: false })) return
  deviceStorage().setItem(key, JSON.stringify({ ...payload, serverDraftId, synced: true }))
}

/** Liegt ein angefangener Beitrag nur in diesem Browser? Abmelden loescht ihn (deviceTraces.ts). */
export function hasUnsavedDraft(): boolean {
  if (deviceStorageLoadFailed()) return true
  try {
    const storage = deviceStorage() as DeviceStorage | undefined
    if (!storage) return false
    return Array.from({ length: storage.length }, (_, index) => storage.key(index) ?? '')
      .filter((key) => key.startsWith('vf:text-draft:'))
      .some((key) => {
        const raw = storage.getItem(key)
        return storedDraftText(raw) !== '' && !StoredDraftSchema.parse(JSON.parse(raw!)).synced
      })
  } catch {
    return false
  }
}

/**
 * Waehlt, womit die Textwerkstatt weitermacht. Ist der lokale Stand vollstaendig gesichert, zaehlt
 * der Server: der Entwurf kann inzwischen an einem anderen Geraet geaendert oder in der
 * Beitragsliste geloescht worden sein (dann null). Ungesicherte Eingaben gehen immer vor.
 */
export async function resolveStoredDraft(raw: string, loadServerDraft: (id: string) => Promise<Pick<z.infer<typeof TextWorkshopDraftRowSchema>, 'id' | 'payload'>>): Promise<RestorableTextWorkshopDraft | null> {
  const { serverDraftId, synced, contentText, ...payload } = StoredDraftSchema.parse(JSON.parse(raw))
  // Fruehere Versionen legten den Rohtext lokal als contentText ab.
  const local = { serverDraftId, synced, payload: contentText === undefined ? payload : { ...payload, factsText: '', observation: contentText } }
  if (!serverDraftId || !synced) return local
  try {
    const row = await loadServerDraft(serverDraftId)
    return { serverDraftId: row.id, synced: true, payload: row.payload }
  } catch (error) {
    return error instanceof ApiRequestError && error.statusCode === 404 ? null : local
  }
}

// SourceMaterial begrenzt einzelne Beobachtungen auf 500 Zeichen. Wir teilen nur an
// Wortgrenzen, damit ein längerer frei formulierter Rohtext vollständig erhalten bleibt.
export function splitObservations(text: string): string[] {
  const observations: string[] = []
  let rest = text
  while (rest.length > 500 && observations.length < 19) {
    const wordBoundary = Math.max(rest.lastIndexOf(' ', 500), rest.lastIndexOf('\n', 500))
    const boundary = wordBoundary > 0 ? wordBoundary : 500
    observations.push(rest.slice(0, boundary).trim())
    rest = rest.slice(boundary).trim()
  }
  if (rest) observations.push(rest.slice(0, 500))
  return observations
}
