import type { ApiEnvironment } from '@vereinsfunk/config'
import type { SupabaseClient } from '@supabase/supabase-js'

// Zwei bewusst getrennte Sperren: der Deployment-Modus stellt sicher, dass dieser Container
// überhaupt keine externen Provider ansprechen kann; die persistierte Einstellung ist der
// sofort wirksame SaaS-Admin-Not-Aus. Fehlt die Zeile (z.B. vor einer Migration), fail closed.
export async function isPublishingAvailable(environment: ApiEnvironment, forService: () => SupabaseClient): Promise<boolean> {
  if (environment.NODE_ENV !== 'production') return environment.PUBLISHING_MODE !== 'disabled'
  if (environment.PUBLISHING_MODE !== 'live') return false
  const setting = await forService().from('platform_settings').select('value').eq('key', 'publishing_enabled').maybeSingle()
  if (setting.error) throw setting.error
  return setting.data?.value === true
}

/** Erscheint ein eingeplanter Beitrag von selbst? Ohne Schluessel kann der Worker ihn nicht anstossen. */
export async function isScheduledPublishingAvailable(environment: ApiEnvironment, forService: () => SupabaseClient): Promise<boolean> {
  return Boolean(environment.INTERNAL_API_TOKEN) && isPublishingAvailable(environment, forService)
}
