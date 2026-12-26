import type { SupabaseClient } from '@supabase/supabase-js'

/**
 * Zu welchen Terminen es schon einen Beitrag gibt: aus /v1/submissions oder aus der Textwerkstatt (eine
 * Sitzung mit uebernommenem Kandidaten, also mit post_id). null, wenn es sich nicht feststellen liess.
 */
export async function idsWithPost(supabase: SupabaseClient, organizationId: string, column: 'fixture_id' | 'club_event_id', ids: string[]): Promise<Set<string> | null> {
  if (!ids.length) return new Set()
  const [submissions, sessions] = await Promise.all([
    supabase.from('submissions').select(column).eq('organization_id', organizationId).in(column, ids),
    supabase.from('composition_sessions').select(column).eq('organization_id', organizationId).not('post_id', 'is', null).in(column, ids),
  ])
  if (submissions.error || sessions.error) return null
  return new Set([...(submissions.data ?? []), ...(sessions.data ?? [])].map((row) => (row as Record<string, string>)[column]!))
}
