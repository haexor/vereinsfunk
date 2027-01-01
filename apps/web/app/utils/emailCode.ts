import { z } from 'zod'

/** Der Code aus der Mail ohne Leerzeichen, sonst null. Die Laenge legt der Anmeldedienst fest (sechs bis zehn Ziffern). */
export function parseEmailCode(input: string): string | null {
  const code = input.replace(/\s/g, '')
  return /^\d{6,10}$/.test(code) ? code : null
}

/** Falsch, abgelaufen und schon benutzt meldet der Anmeldedienst gleich, deshalb nennt der Satz alle drei Faelle. */
export function emailCodeError(error: { status?: number | undefined; code?: string | undefined }): string {
  if (error.status === 429) return 'Das waren zu viele Versuche. Warte ein paar Minuten und versuche es noch einmal.'
  if (error.code === 'otp_expired') return 'Der Code ist falsch, abgelaufen oder schon benutzt. Prüfe die Ziffern oder lass dir einen neuen schicken.'
  return 'Der Code ließ sich nicht prüfen. Versuche es noch einmal.'
}

/**
 * Der Anmeldedienst verschickt an eine Adresse mit Konto nur eine Mail je Minute, eine Adresse ohne Konto
 * kennt die Grenze nicht. Als Fehler gezeigt, verriete sie das Konto; der letzte Code gilt ohnehin noch.
 * Das allgemeine Mail-Limit traegt denselben Code und ist nur am Text zu unterscheiden.
 */
export function wasJustSent(error: { status?: number | undefined; message: string } | null): boolean {
  return error?.status === 429 && /only request this after/i.test(error.message)
}

const PENDING_KEY = 'vf:pending-code'
const SIGNED_OUT_KEY = 'vf:signed-out-at'
const PENDING_MS = 60 * 60 * 1000
const PendingCodeSchema = z.object({
  page: z.enum(['anmelden', 'registrieren']),
  email: z.string(),
  displayName: z.string().optional(),
  sentAt: z.number(),
})
export type PendingCode = z.infer<typeof PendingCodeSchema>

/** Merkt sich die Mail fuer diesen Tab: Auf dem Telefon laedt er oft neu, waehrend jemand in der Mail-App ist. */
export function rememberPendingCode(pending: PendingCode): void {
  try {
    sessionStorage.setItem(PENDING_KEY, JSON.stringify(pending))
  } catch {
    // Gesperrter Speicher: Nach dem Neuladen beginnt die Seite dann von vorn.
  }
}

/** Die noch gueltige Mail dieser Seite, sonst null. */
export function readPendingCode(page: PendingCode['page']): PendingCode | null {
  try {
    const pending = PendingCodeSchema.parse(JSON.parse(sessionStorage.getItem(PENDING_KEY) ?? 'null'))
    if (pending.sentAt <= Number(localStorage.getItem(SIGNED_OUT_KEY))) return null
    return pending.page === page && Date.now() - pending.sentAt < PENDING_MS ? pending : null
  } catch {
    return null
  }
}

export function forgetPendingCode(): void {
  try {
    sessionStorage.removeItem(PENDING_KEY)
  } catch {
    // Gesperrter Speicher: dort liegt auch nichts.
  }
}

/** Beim Abmelden: Andere Tabs haben einen eigenen Speicher, deshalb gilt auch dort keine aeltere Mail mehr. */
export function voidPendingCodes(): void {
  forgetPendingCode()
  try {
    localStorage.setItem(SIGNED_OUT_KEY, String(Date.now()))
  } catch {
    // Gesperrter Speicher: dort liegt auch nichts.
  }
}
