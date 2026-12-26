import type { PostDetail } from '@vereinsfunk/contracts'
import type { SupabaseClient } from '@supabase/supabase-js'
import { fetchAllRowsForIds } from '../supabase.js'

const SIGNED_URL_SECONDS = 600

/**
 * Medien von Fassungen zum Ansehen, je Fassung in ihrer Reihenfolge. post_media und media_derivatives
 * verlangen per RLS eine Vereinsrolle, deshalb der Service-Client: Aufrufen darf das nur, wer die
 * Fassungen selbst lesen durfte. Signiert werden nur fertige Ableitungen dieser Fassungen, nie Originale.
 */
export async function signedPostMedia(
  service: SupabaseClient,
  organizationId: string,
  postVersionIds: readonly string[],
  options: { coverOnly?: boolean } = {},
): Promise<ReadonlyMap<string, PostDetail['media']>> {
  const media = await fetchAllRowsForIds<{ id: string; post_version_id: string; alt_text: string; media_derivative_id: string }>(postVersionIds, (batch, from, to) => {
    const query = service.from('post_media').select('id, post_version_id, alt_text, media_derivative_id').eq('organization_id', organizationId).in('post_version_id', batch)
    return (options.coverOnly ? query.eq('position', 0) : query).order('position').order('id').range(from, to)
  })
  const derivatives = await fetchAllRowsForIds<{ id: string; object_path: string; mime_type: string; status: string }>(
    [...new Set(media.map((row) => row.media_derivative_id))],
    (batch, from, to) => service.from('media_derivatives').select('id, object_path, mime_type, status').eq('organization_id', organizationId).in('id', batch).order('id').range(from, to),
  )
  const paths = derivatives.filter((row) => row.status === 'ready').map((row) => row.object_path)
  const signed = paths.length > 0 ? await service.storage.from('rendered-media').createSignedUrls(paths, SIGNED_URL_SECONDS) : null
  if (signed?.error) throw signed.error
  const urlByPath = new Map((signed?.data ?? []).map((entry) => [entry.path, entry.signedUrl]))
  const derivativeById = new Map(derivatives.map((row) => [row.id, row]))
  const mediaByVersion = new Map<string, PostDetail['media']>()
  for (const row of media) {
    const derivative = derivativeById.get(row.media_derivative_id)
    const item = {
      id: row.id, altText: row.alt_text, mimeType: derivative?.mime_type ?? null,
      isReady: derivative?.status === 'ready', signedUrl: (derivative && urlByPath.get(derivative.object_path)) || null,
    }
    mediaByVersion.set(row.post_version_id, [...(mediaByVersion.get(row.post_version_id) ?? []), item])
  }
  return mediaByVersion
}
