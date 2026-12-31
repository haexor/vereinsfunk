import { forgetPendingCode } from './emailCode'

/** Weiter zum Ziel, wenn die Person inzwischen angemeldet ist, etwa ueber den Link in einem anderen Tab. Gibt eine Fehlermeldung zurueck, bei Erfolg ''. */
export async function continueSignedIn(target: string): Promise<string> {
  forgetPendingCode()
  try {
    // Dieser Tab haelt die Person noch fuer abgemeldet.
    await refreshSession()
    await navigateTo(target, { replace: true })
    return ''
  } catch {
    // Auf der Seite bleiben: Das Ziel zeigte nur einen Fehler, hier geht noch die Anmeldung mit einem anderen Konto.
    return 'Du bist angemeldet, aber deine Daten ließen sich nicht laden. Lade die Seite neu.'
  }
}
