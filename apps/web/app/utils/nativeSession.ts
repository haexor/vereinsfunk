import { isAuthApiError, type SupabaseClient, type SupportedStorage } from '@supabase/supabase-js'
import { clearSessionToken, readSessionToken, writeSessionToken } from './nativeApp'

// specs/011: In der App liegt nur das Erneuerungstoken dauerhaft, und zwar im Schluesselspeicher des
// Geraets. Die Sitzung selbst haelt der Arbeitsspeicher; jeder Start holt sie neu.

type Auth = SupabaseClient['auth']
export type SessionStart = 'ready' | 'offline'

const memory = new Map<string, string>()
const memoryStorage: SupportedStorage = {
  getItem: (key) => memory.get(key) ?? null,
  setItem: (key, value) => { memory.set(key, value) },
  removeItem: (key) => { memory.delete(key) },
}

/**
 * Wo supabase-js die Sitzung haelt und mit welchem Token sie beginnt. Ohne Schluesselspeicher (Linux)
 * bleibt sie im Fensterspeicher, der das Neuladen uebersteht und mit der App endet.
 */
export async function openNativeSession(): Promise<{ storage: SupportedStorage; token: string | null; hasKeystore: boolean }> {
  try {
    return { storage: memoryStorage, token: await readSessionToken(), hasKeystore: true }
  } catch {
    return { storage: sessionStorage, token: null, hasKeystore: false }
  }
}

/** Jedes neue Token sofort sichern: das vorige gilt nach dem Erneuern nicht mehr. */
export function keepSessionToken(auth: Auth): void {
  let kept: string | null = null
  auth.onAuthStateChange(async (_event, session) => {
    if (!session || session.refresh_token === kept) return
    kept = session.refresh_token
    await writeSessionToken(kept).catch(() => {
      console.error('Die Anmeldung konnte nicht im Schlüsselspeicher gesichert werden')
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
  await clearSessionToken().catch(() => undefined)
}
