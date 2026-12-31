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
