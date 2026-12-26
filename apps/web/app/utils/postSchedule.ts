import { ApiRequestError } from './apiClient'
import { localDateKey, zonedTimeIso } from './memberDates'
import { formatDay } from './startPage'

// Plan 060: Zeiten zum Einplanen und was beim Einplanen schiefgehen kann, in Worten.

const DAY_MS = 24 * 60 * 60_000

/** Zwei naheliegende Zeiten in der Zeitzone des Vereins: morgen Abend und der naechste Samstag danach. */
export function timeChoices(now: Date, timeZone: string): { label: string; scheduledFor: string }[] {
  // Mit dem Kalendertag rechnen, nicht mit der Uhrzeit: So verschiebt die Zeitumstellung nichts.
  const today = Date.parse(`${localDateKey(now, timeZone)}T00:00:00Z`)
  const day = (offset: number) => new Date(today + offset * DAY_MS).toISOString().slice(0, 10)
  const untilSaturday = (6 - new Date(today).getUTCDay() + 7) % 7
  const saturday = day(untilSaturday < 2 ? untilSaturday + 7 : untilSaturday)
  return [
    { label: 'Morgen, 17:30', scheduledFor: zonedTimeIso(`${day(1)}T17:30`, timeZone) },
    { label: `${formatDay(saturday, timeZone)}, 10:00`, scheduledFor: zonedTimeIso(`${saturday}T10:00`, timeZone) },
  ]
}

const MESSAGES: Record<string, string> = {
  time_in_past: 'Diese Zeit liegt in der Vergangenheit. Wähle eine spätere.',
  quota_exceeded: 'Die Grenze für Beiträge auf diesem Kanal ist erreicht.',
  content_quota_exceeded: 'Die Grenze eures Tarifs für Beiträge dieser Art ist in diesem Monat erreicht.',
  content_duration_exceeded: 'Das Video ist länger, als euer Tarif erlaubt.',
  channel_not_allowed: 'Ein Kanal steht für diesen Beitrag nicht mehr zur Verfügung. Sieh unter „Kanäle“ nach, ob er noch verbunden und freigegeben ist.',
  media_gate_blocked: 'Ein Bild oder Video ist noch nicht freigegeben. Der Hinweis dazu steht oben.',
  publishing_disabled: 'Das Veröffentlichen ist gerade abgeschaltet.',
  approval_invalidated: 'Die Freigabe gilt nicht mehr, weil sich etwas geändert hat.',
}

export function scheduleErrorMessage(error: unknown): string {
  if (!(error instanceof ApiRequestError)) return 'Das hat nicht geklappt. Bitte versuche es erneut.'
  if (MESSAGES[error.code]) return MESSAGES[error.code]!
  return error.statusCode !== undefined && [403, 404, 409].includes(error.statusCode)
    ? 'Das ging nicht mehr, weil sich der Stand inzwischen geändert hat.'
    : 'Das hat nicht geklappt. Bitte versuche es erneut.'
}
