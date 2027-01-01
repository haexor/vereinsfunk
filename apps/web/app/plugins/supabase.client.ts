import { createClient, type SupabaseClient } from '@supabase/supabase-js'

/** specs/011: dieselbe Anmeldung, aber das Token liegt im Schluesselspeicher statt im localStorage. */
async function createAppClient(url: string, key: string): Promise<SupabaseClient> {
  const { hasKeystore } = useAppStart()
  const { storage, token, hasKeystore: found } = await openNativeSession()
  hasKeystore.value = found
  const supabase = createClient(url, key, { auth: { persistSession: true, detectSessionInUrl: false, storage } })
  if (found) keepSessionToken(supabase.auth)
  if (token) await waitForSession(restoreNativeSession(supabase.auth, token))
  return supabase
}

export default defineNuxtPlugin(async () => {
  const config = useRuntimeConfig()
  if (isNativeApp()) {
    void checkAppVersion()
    const supabase = await createAppClient(config.public.supabaseUrl, config.public.supabaseAnonKey)
    return { provide: { supabase } }
  }
  const supabase = createClient(config.public.supabaseUrl, config.public.supabaseAnonKey, {
    auth: { persistSession: true, detectSessionInUrl: true },
  })

  // Kein Sicherheitsmechanismus, nur ein Hinweis fuer die serverseitige Middleware-Vorpruefung.
  // Die Sitzung selbst liegt dauerhaft im localStorage. Als Sitzungs-Cookie ohne maxAge ginge der
  // Hinweis beim Browser-Neustart verloren und die Middleware schickte eine weiterhin angemeldete
  // Person serverseitig auf /anmelden. Refresh-Tokens laufen ohne Session-Timebox
  // (supabase/config.toml) nicht ab, deshalb gilt der Hinweis so lange, wie Browser ein Cookie
  // hoechstens halten (400 Tage); refresh verlaengert ihn bei jedem Auth-Ereignis.
  const sessionMarker = useCookie<boolean | null>('sb-session', {
    sameSite: 'lax',
    secure: window.location.protocol === 'https:',
    maxAge: 400 * 24 * 60 * 60,
    refresh: true,
    default: () => null,
  })
  supabase.auth.onAuthStateChange((_event, session) => {
    sessionMarker.value = session ? true : null
  })

  return { provide: { supabase } }
})

declare module '#app' {
  interface NuxtApp {
    $supabase: SupabaseClient
  }
}
