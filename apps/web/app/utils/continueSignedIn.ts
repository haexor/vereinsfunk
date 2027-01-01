import { forgetPendingCode, type PendingCode } from './emailCode'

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
    // Dieser Tab haelt die Person noch fuer abgemeldet.
    await refreshSession()
    await navigateTo(target, { replace: true })
  } catch {
    return false
  }
  forgetPendingCode()
  return true
}
