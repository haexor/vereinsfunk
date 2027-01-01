import { createClient } from '@supabase/supabase-js'
import type { WorkerEnvironment } from '@vereinsfunk/config'
import { ConsentScopeSchema, ConsentSignerRoleSchema, UuidSchema } from '@vereinsfunk/contracts'
import { mayKeepCardPhoto } from '@vereinsfunk/domain'
import { z } from 'zod'

// specs/012-card-creator, FR-011: Ein Foto darf nur mit gueltiger Einwilligung gespeichert sein. Beim Widerruf loescht
// die API sofort. Hier faellt weg, was uebrig bleibt: abgelaufene Einwilligungen, Ausgetretene, gescheiterte Loeschungen.

export interface CardPhotoToCheck { id: string; paths: string[]; isAllowed: boolean }
export interface CardPhotoCleanupDependencies {
  /** Die naechsten Fotos nach dieser Kennung; leer am Ende. */
  loadPage(after: string | null): Promise<CardPhotoToCheck[]>
  remove(photo: CardPhotoToCheck): Promise<void>
  log(fields: Record<string, unknown>, message: string): void
}
export interface CardPhotoCleanupRunner { run(): Promise<void> }

// Klein genug, dass alle Einwilligungen dieser Personen in eine Antwort passen.
const PAGE_SIZE = 50

export async function cleanUpCardPhotos({ loadPage, remove, log }: CardPhotoCleanupDependencies): Promise<void> {
  for (let page = await loadPage(null); page.length > 0; page = await loadPage(page.at(-1)!.id)) {
    for (const photo of page) {
      if (photo.isAllowed) continue
      // Ein Fehler haelt die uebrigen nicht auf; der naechste Lauf versucht es wieder.
      await remove(photo).catch((error: unknown) => log({ err: error, photoId: photo.id }, 'card photo without consent could not be deleted'))
    }
  }
}

const PhotoRowsSchema = z.array(z.object({
  id: UuidSchema, original_path: z.string(), cutout_path: z.string().nullable(),
  person: z.object({ id: UuidSchema, status: z.string(), is_minor: z.boolean() }),
}))
// Alte Zeilen halten {}: Sie decken nichts ab, duerfen den Lauf aber nicht abbrechen.
export const ConsentRowsSchema = z.array(z.object({
  directory_person_id: UuidSchema, guardian_confirmed: z.boolean(), signer_role: ConsentSignerRoleSchema.nullable(), superseded_by: z.string().nullable(), revoked_at: z.string().nullable(),
  valid_from: z.string().nullable(), valid_until: z.string().nullable(), scope_structured: ConsentScopeSchema.partial(),
}))

export function createCardPhotoCleanupRunner(
  config: Pick<WorkerEnvironment, 'SUPABASE_URL' | 'SUPABASE_SERVICE_ROLE_KEY'>,
  log: CardPhotoCleanupDependencies['log'],
): CardPhotoCleanupRunner {
  const supabase = createClient(config.SUPABASE_URL, config.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } })
  return {
    run: () => cleanUpCardPhotos({
      log,
      async loadPage(after) {
        const query = supabase.from('card_photos').select('id, original_path, cutout_path, person:directory_people!inner(id, status, is_minor)').order('id').limit(PAGE_SIZE)
        const photos = await (after ? query.gt('id', after) : query)
        if (photos.error) throw photos.error
        const rows = PhotoRowsSchema.parse(photos.data)
        if (rows.length === 0) return []
        const consents = await supabase.from('consent_records')
          .select('directory_person_id, guardian_confirmed, signer_role, superseded_by, revoked_at, valid_from, valid_until, scope_structured')
          .in('directory_person_id', [...new Set(rows.map((row) => row.person.id))]).is('revoked_at', null).is('superseded_by', null)
        if (consents.error) throw consents.error
        const records = ConsentRowsSchema.parse(consents.data)
        const now = new Date()
        return rows.map(({ id, original_path: original, cutout_path: cutout, person }) => ({
          id, paths: cutout ? [original, cutout] : [original],
          isAllowed: records.some((row) => row.directory_person_id === person.id && mayKeepCardPhoto({
            guardianConfirmed: row.guardian_confirmed, signerRole: row.signer_role, subjectIsMinor: person.is_minor, supersededBy: row.superseded_by, revokedAt: row.revoked_at,
            validFrom: row.valid_from, validUntil: row.valid_until, scopeStructured: row.scope_structured, personLeft: person.status === 'left',
          }, now)),
        }))
      },
      async remove({ id, paths }) {
        // Erst die Dateien: Scheitert das, bleiben die Pfade fuer den naechsten Lauf stehen.
        const removed = await supabase.storage.from('card-photos').remove(paths)
        if (removed.error) throw removed.error
        const deleted = await supabase.from('card_photos').delete().eq('id', id)
        if (deleted.error) throw deleted.error
      },
    }),
  }
}
