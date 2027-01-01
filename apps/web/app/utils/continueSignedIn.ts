import { forgetPendingCode, type PendingCode } from './emailCode'
import { isNativeApp } from './nativeApp'

/**
 * Weiter zum Ziel, wenn die Person inzwischen angemeldet ist, etwa ueber den Link in einem anderen Tab.
 * Wartet noch ein Code fuer eine andere Adresse, bleibt die Seite stehen. Gibt false zurueck, wenn die
 * Person angemeldet ist, ihre Daten aber nicht laden; an der Seite aendert sich dann nichts.
 */
export async function continueSignedIn(target: string, pending: PendingCode | null): Promise<boolean> {
  const { data } = await useSupabaseClient().auth.getSession()
  if (!data.session) return true
  if (pending && data.session.user.email?.toLowerCase() !== pending.email.toLowerCase()) return true
  try {
    // Auf dem Server beendet: Der Code ist dann der Weg hinein.
    if (!(await refreshSession()).value) return true
    // Ohne den Cookie-Hinweis (plugins/supabase.client.ts) schickte der Server einen neuen Aufruf sofort
    // hierher zurueck, ohne Ende.
    // Die App hat keinen Server.
    if (!isNativeApp() && !/(^|; )sb-session=/.test(document.cookie)) {
      await navigateTo(target, { replace: true })
      forgetPendingCode()
      return true
    }
  } catch {
    return false
  }
  forgetPendingCode()
  // Neu laden wie auth/callback.vue: Im Speicher der App kann noch Stand der vorherigen Person liegen.
  window.location.replace(target)
  return true
}
