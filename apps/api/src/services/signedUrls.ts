import type { SupabaseClient } from '@supabase/supabase-js'

/** Signiert Pfade eines privaten Buckets; Pfade ohne signierte URL fehlen in der Map. */
export async function signStorageUrls(service: SupabaseClient, bucket: string, paths: string[], expiresInSeconds: number): Promise<ReadonlyMap<string, string>> {
  if (paths.length === 0) return new Map()
  const signed = await service.storage.from(bucket).createSignedUrls(paths, expiresInSeconds)
  if (signed.error) throw signed.error
  return new Map(signed.data.flatMap((entry) => (entry.path && entry.signedUrl ? [[entry.path, entry.signedUrl] as const] : [])))
}
