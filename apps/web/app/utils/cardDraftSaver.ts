import type { SavedCardDraft } from '@vereinsfunk/contracts'
import { ApiRequestError } from './apiClient'

export type DraftState = 'pending' | 'saving' | 'saved' | 'invalid' | 'failed' | 'conflict'

const DELAY_MS = 1000
const RETRY_MS = 10_000

/**
 * Speichert einen Entwurf kurz nach der letzten Aenderung, immer nur einmal zugleich. Hat jemand anderes
 * inzwischen gespeichert, haelt er an und behaelt die Eingaben, bis die Person entscheidet.
 */
export function createCardDraftSaver<T>({ revision, save, onState }: {
  // null legt die Karte mit dem ersten Speichern an.
  revision: number | null
  save: (content: T, expectedRevision: number | null) => Promise<SavedCardDraft>
  onState: (state: DraftState) => void
}) {
  let waiting: { content: T } | null = null
  // Abgeschickt, aber ohne Antwort: Die API kann ihn gespeichert haben. Nur denselben Stand erkennt sie wieder,
  // deshalb geht er vor einem neueren noch einmal hin.
  let unanswered: { content: T } | null = null
  let serverErrors = 0
  let running: Promise<void> | null = null
  let timer: ReturnType<typeof setTimeout> | undefined
  let lastSaved: SavedCardDraft | null = null
  let state: DraftState | null = null
  let isInvalid = false
  let isStopped = false

  function report(next: DraftState) {
    if (next === state || isStopped) return
    state = next
    onState(next)
  }

  function schedule(delay: number) {
    clearTimeout(timer)
    // Den Fehler zeigt der Zustand an.
    timer = setTimeout(() => { run().catch(() => undefined) }, delay)
  }

  async function saveWaiting() {
    while (waiting && !isStopped) {
      const current: { content: T } = unanswered ?? waiting
      if (current === waiting) waiting = null
      report('saving')
      try {
        lastSaved = await save(current.content, revision)
        revision = lastSaved.revision
        unanswered = null
      } catch (error) {
        const hasNewer = waiting !== null
        waiting ??= current
        const { code, statusCode } = error instanceof ApiRequestError ? error : { code: '', statusCode: undefined }
        const isUnanswered = statusCode === undefined || statusCode >= 500
        // Scheitert die API selbst (500) zweimal an demselben Stand, liegt es an ihm. Ist sie nicht erreichbar
        // (keine Verbindung, 502 bis 504), sagt das nichts: Dann bleibt offen, ob er gespeichert ist.
        if (unanswered === null) serverErrors = 0
        if (statusCode === 500) serverErrors += 1
        unanswered = isUnanswered && serverErrors < 2 ? current : null
        report(code === 'draft_conflict' ? 'conflict' : 'failed')
        // Nur ohne Antwort oder bei einem Serverfehler lohnt ein weiterer Versuch.
        if (!isStopped && isUnanswered) schedule(RETRY_MS)
        // Was waehrenddessen neu eingegeben wurde, hat die API noch nicht abgelehnt.
        else if (hasNewer && code !== 'draft_conflict') schedule(DELAY_MS)
        throw error
      }
    }
    report(isInvalid ? 'invalid' : 'saved')
  }

  function run(): Promise<void> {
    clearTimeout(timer)
    running ??= saveWaiting().finally(() => { running = null })
    return running
  }

  return {
    /** Neuer Stand; null, solange Angaben fehlen oder falsch sind. */
    change(content: T | null) {
      isInvalid = content === null
      waiting = content === null ? null : { content }
      if (state === 'conflict') return
      clearTimeout(timer)
      if (isInvalid) return report('invalid')
      if (running) return
      report('pending')
      schedule(DELAY_MS)
    },
    /** Speichert sofort. Liefert den zuletzt gespeicherten Stand, null, wenn es nichts zu speichern gab. */
    async flush(): Promise<SavedCardDraft | null> {
      if (state === 'conflict') throw new ApiRequestError('draft_conflict', 409)
      if (isInvalid) throw new ApiRequestError('invalid_request', 400)
      await running
      if (waiting) await run()
      return lastSaved
    },
    /** Der Konflikt fiel woanders auf, etwa beim Speichern einer Version: anhalten, bis die Person entscheidet. */
    conflict(content: T) {
      clearTimeout(timer)
      waiting = { content }
      report('conflict')
    },
    /** Nach einem Konflikt: den eigenen Stand ueber den neueren legen. */
    async overwrite(currentRevision: number | null) {
      revision = currentRevision
      if (isInvalid) return report('invalid')
      report('pending')
      await run()
    },
    hasUnsaved: () => waiting !== null || running !== null || isInvalid,
    /** Verwirft, was noch nicht gespeichert ist. */
    stop() {
      isStopped = true
      isInvalid = false
      waiting = null
      clearTimeout(timer)
    },
  }
}
