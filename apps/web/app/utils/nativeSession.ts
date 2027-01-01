import { isAuthApiError, type SupabaseClient, type SupportedStorage } from '@supabase/supabase-js'
import { clearSessionToken, readSessionToken, writeSessionToken } from './nativeApp'

// specs/011: In der App liegt nur das Erneuerungstoken dauerhaft, und zwar im Schluesselspeicher des
// Geraets. Die Sitzung selbst haelt der Arbeitsspeicher; jeder Start holt sie neu.

type Auth = SupabaseClient['auth']
export type SessionStart = 'ready' | 'offline'

// Merker im Fensterspeicher: Der Schluesselspeicher hat das Speichern abgelehnt.
const WINDOW_ONLY = 'vf-window-only'
// Merker auf dem Geraet: abgemeldet, aber das Token liess sich nicht loeschen.
const SIGNED_OUT = 'vf-signed-out'

const memory = new Map<string, string>()
let isWindowOnly = false
const memoryStorage: SupportedStorage = {
  getItem: (key) => isWindowOnly ? sessionStorage.getItem(key) : memory.get(key) ?? null,
  setItem: (key, value) => { if (isWindowOnly) sessionStorage.setItem(key, value); else memory.set(key, value) },
  removeItem: (key) => { if (isWindowOnly) sessionStorage.removeItem(key); else memory.delete(key) },
}

// Ab hier uebersteht die Sitzung wenigstens das Neuladen nach der Anmeldung.
function keepInWindow(): void {
  for (const [key, value] of memory) sessionStorage.setItem(key, value)
  sessionStorage.setItem(WINDOW_ONLY, '1')
  memory.clear()
  isWindowOnly = true
}

/**
 * Wo supabase-js die Sitzung haelt und mit welchem Token sie beginnt. Ohne Schluesselspeicher (Linux)
 * bleibt sie im Fensterspeicher, der das Neuladen uebersteht und mit der App endet.
 */
export async function openNativeSession(): Promise<{ storage: SupportedStorage; token: string | null; hasKeystore: boolean }> {
  const withoutKeystore = { storage: sessionStorage, token: null, hasKeystore: false }
  if (sessionStorage.getItem(WINDOW_ONLY)) return withoutKeystore
  try {
    if (!localStorage.getItem(SIGNED_OUT)) return { storage: memoryStorage, token: await readSessionToken(), hasKeystore: true }
    // Der letzte Abmeldeversuch blieb unvollstaendig: das alte Token nie benutzen. Laesst es sich weiter
    // nicht loeschen, gibt es auch keinen Speicher, auf den man sich verlassen kann.
    await clearSessionToken()
    localStorage.removeItem(SIGNED_OUT)
    return { storage: memoryStorage, token: null, hasKeystore: true }
  } catch {
    return withoutKeystore
  }
}

/** Jedes neue Token sofort sichern: das vorige gilt nach dem Erneuern nicht mehr. */
export function keepSessionToken(auth: Auth): void {
  let kept: string | null = null
  auth.onAuthStateChange(async (_event, session) => {
    if (!session || session.refresh_token === kept) return
    kept = session.refresh_token
    await writeSessionToken(kept).then(() => localStorage.removeItem(SIGNED_OUT), () => {
      console.error('Die Anmeldung konnte nicht im Schlüsselspeicher gesichert werden')
      keepInWindow()
      // Das vorige Token gilt nicht mehr und darf beim naechsten Start nicht benutzt werden.
      void clearSessionToken().catch(() => undefined)
    })
  })
}

/** Meldet mit dem Token an. Nur eine Ablehnung des Dienstes verwirft es, kein Netzfehler. */
export async function restoreNativeSession(auth: Auth, token: string): Promise<SessionStart> {
  const error = await auth.refreshSession({ refresh_token: token }).then((result) => result.error, (cause: unknown) => cause)
  if (!error) return 'ready'
  // Ohne Fehlercode kam die Antwort nicht vom Anmeldedienst, sondern etwa von einem Proxy.
  const isRejected = isAuthApiError(error) && Boolean(error.code) && error.status >= 400 && error.status < 500 && error.status !== 429
  if (!isRejected) return 'offline'
  await clearSessionToken().catch(() => undefined)
  return 'ready'
}

/** Beim Abmelden, auch ohne Netz. */
export async function forgetNativeSession(): Promise<void> {
  memory.clear()
  sessionStorage.clear()
  isWindowOnly = false
  await clearSessionToken().catch(() => localStorage.setItem(SIGNED_OUT, '1'))
}
