import { forgetPendingCode } from './emailCode'

/** Weiter zum Ziel, wenn die Person inzwischen angemeldet ist, etwa ueber den Link in einem anderen Tab. */
export async function continueSignedIn(target: string): Promise<void> {
  forgetPendingCode()
  try {
    // Dieser Tab haelt die Person noch fuer abgemeldet.
    await refreshSession()
    await navigateTo(target, { replace: true })
  } catch {
    // Die Rechte laden nicht: Erst ein neuer Seitenaufruf zeigt den Fehler, navigateTo() bliebe stumm stehen.
    window.location.replace(target)
  }
}
