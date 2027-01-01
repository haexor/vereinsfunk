import type { CardContent, CardPhoto } from '@vereinsfunk/contracts'
import { allowsCardPhoto, mayKeepCardPhoto, type ConsentRecordForEvaluation } from '@vereinsfunk/domain'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { FastifyBaseLogger } from 'fastify'
import { assertImageStyleInputSize, limitedSharp } from '../imageStyleInput.js'
import { detectMediaMimeType } from '../mediaUpload.js'
import { CONSENT_RECORD_SELECT, type ConsentRecordRow } from '../routes/shared.js'
import { signStorageUrls } from './signedUrls.js'

// specs/012-card-creator: Fotos auf Sammelkarten. Gespeichert und gezeigt nur mit gueltiger Einwilligung.

export const CARD_PHOTO_BUCKET = 'card-photos'
export const MAX_CARD_PHOTOS = 5
const MAX_EDGE = 2048
const URL_SECONDS = 600
const PHOTO_COLUMNS = 'id, directory_person_id, original_path, cutout_path, width, height, created_at, created_by'

export interface CardPhotoRow {
  id: string; directory_person_id: string; original_path: string; cutout_path: string | null; width: number; height: number; created_at: string; created_by: string | null
}

/** Personen mit einer Einwilligung, die `accepts` genuegt. */
async function peopleWithConsent(service: SupabaseClient, organizationId: string, personIds: readonly string[], accepts: (record: ConsentRecordForEvaluation) => boolean): Promise<ReadonlySet<string>> {
  if (personIds.length === 0) return new Set()
  const [people, consents] = await Promise.all([
    service.from('directory_people').select('id, status, is_minor').eq('organization_id', organizationId).in('id', personIds),
    service.from('consent_records').select(CONSENT_RECORD_SELECT).eq('organization_id', organizationId)
      .in('directory_person_id', personIds).is('revoked_at', null).is('superseded_by', null),
  ])
  if (people.error) throw people.error
  if (consents.error) throw consents.error
  const personById = new Map((people.data as { id: string; status: string; is_minor: boolean }[]).map((row) => [row.id, row]))
  const isAccepted = (row: ConsentRecordRow) => {
    const person = row.directory_person_id ? personById.get(row.directory_person_id) : undefined
    return person !== undefined && accepts({
      guardianConfirmed: row.guardian_confirmed, signerRole: row.signer_role, subjectIsMinor: person.is_minor, supersededBy: row.superseded_by,
      revokedAt: row.revoked_at, validFrom: row.valid_from, validUntil: row.valid_until, scopeStructured: row.scope_structured, personLeft: person.status === 'left',
    })
  }
  return new Set((consents.data as unknown as ConsentRecordRow[]).filter(isAccepted).map((row) => row.directory_person_id!))
}

/** Personen, deren Foto in dieser Abteilung auf einer Karte erscheinen darf. */
export function peopleWithPhotoConsent(service: SupabaseClient, scope: { organizationId: string; departmentId: string }, personIds: readonly string[]): Promise<ReadonlySet<string>> {
  const now = new Date()
  return peopleWithConsent(service, scope.organizationId, personIds, (record) => allowsCardPhoto(record, now, scope.departmentId))
}

export async function loadCardPhotos(service: SupabaseClient, organizationId: string, personIds: readonly string[]): Promise<CardPhotoRow[]> {
  if (personIds.length === 0) return []
  const photos = await service.from('card_photos').select(PHOTO_COLUMNS).eq('organization_id', organizationId).in('directory_person_id', personIds).order('created_at')
  if (photos.error) throw photos.error
  return photos.data as CardPhotoRow[]
}

/** Alles, was zum Ausliefern der Fotos noetig ist. Adressen gibt es nur fuer Personen mit Einwilligung. */
export async function loadPhotoAccess(service: SupabaseClient, scope: { organizationId: string; departmentId: string }, personIds: readonly string[]) {
  const [allowed, photos] = await Promise.all([peopleWithPhotoConsent(service, scope, personIds), loadCardPhotos(service, scope.organizationId, personIds)])
  const shown = photos.filter((row) => allowed.has(row.directory_person_id))
  const urls = await signStorageUrls(service, CARD_PHOTO_BUCKET, shown.flatMap((row) => [row.original_path, ...(row.cutout_path ? [row.cutout_path] : [])]), URL_SECONDS)

  return {
    allowed,
    photosOf: (personId: string): CardPhoto[] => shown.filter((row) => row.directory_person_id === personId).flatMap((row) => {
      const url = urls.get(row.original_path)
      return url ? [{ id: row.id, url, cutoutUrl: (row.cutout_path && urls.get(row.cutout_path)) ?? null, width: row.width, height: row.height, createdAt: row.created_at }] : []
    }),
    /** Inhalt einer Karte mit der Adresse ihres Fotos. Ein geloeschtes Foto verschwindet auch aus dem Inhalt. */
    withPhoto(personId: string, content: CardContent, canManage: boolean) {
      const row = photos.find((photo) => photo.id === content.photo?.photoId && photo.directory_person_id === personId)
      // Wer nur ansieht, darf am Verweis nicht erkennen, dass die Einwilligung fehlt.
      const isHidden = !canManage && !allowed.has(personId)
      if (!content.photo || !row || isHidden) return { content: { ...content, photo: null }, photoUrl: null, photoBlocked: false }
      const path = content.photo.useCutout && row.cutout_path ? row.cutout_path : row.original_path
      return { content, photoUrl: urls.get(path) ?? null, photoBlocked: canManage && !allowed.has(personId) }
    },
  }
}

/** Prueft, dreht, verkleinert und kodiert neu; Metadaten wie der Aufnahmeort fallen dabei weg. null: kein lesbares Bild. */
export async function readCardImage(buffer: Buffer): Promise<{ data: Buffer; width: number; height: number } | null> {
  // Vor sharp, das sonst auch SVG und andere Formate oeffnet.
  if (!detectMediaMimeType(buffer)?.startsWith('image/')) return null
  try {
    await assertImageStyleInputSize(buffer)
    const { data, info } = await limitedSharp(buffer).rotate()
      .resize({ width: MAX_EDGE, height: MAX_EDGE, fit: 'inside', withoutEnlargement: true }).webp({ quality: 90 }).toBuffer({ resolveWithObject: true })
    return { data, width: info.width, height: info.height }
  } catch {
    return null
  }
}

/** Erst die Dateien: Scheitert das, bleiben die Zeilen und damit die Pfade fuer einen neuen Versuch stehen. */
export async function deleteCardPhotos(service: SupabaseClient, rows: readonly Pick<CardPhotoRow, 'id' | 'original_path' | 'cutout_path'>[]): Promise<void> {
  if (rows.length === 0) return
  const removed = await service.storage.from(CARD_PHOTO_BUCKET).remove(rows.flatMap((row) => [row.original_path, ...(row.cutout_path ? [row.cutout_path] : [])]))
  if (removed.error) throw removed.error
  const deleted = await service.from('card_photos').delete().in('id', rows.map((row) => row.id))
  if (deleted.error) throw deleted.error
}

export async function purgeCardPhotos(service: SupabaseClient, organizationId: string, personId: string): Promise<void> {
  await deleteCardPhotos(service, await loadCardPhotos(service, organizationId, [personId]))
}

/**
 * Nach einem Widerruf: loescht die Fotos, wenn keine andere Einwilligung mehr traegt. Der Widerruf ist dann schon
 * gespeichert und das Foto wird nicht mehr gezeigt. Ein Fehler wird deshalb nur geloggt; der Worker holt das Loeschen
 * nachts nach (apps/worker/src/cardPhotoCleanup.ts).
 */
export async function purgeCardPhotosAfterRevocation(
  service: SupabaseClient, log: Pick<FastifyBaseLogger, 'error'>, consent: { organization_id: string; directory_person_id: string | null },
): Promise<void> {
  const { organization_id: organizationId, directory_person_id: personId } = consent
  if (!personId) return
  try {
    const now = new Date()
    if ((await peopleWithConsent(service, organizationId, [personId], (record) => mayKeepCardPhoto(record, now))).has(personId)) return
    await purgeCardPhotos(service, organizationId, personId)
  } catch (error) {
    log.error({ err: error, personId }, 'card photo removal after consent revocation failed')
  }
}

/** Karten und Kartenfotos einer Person fuer die Auskunft: alle Angaben, von den Fotos nur die Metadaten. */
export async function loadCardExport(service: SupabaseClient, organizationId: string, personId: string) {
  const [cards, photos] = await Promise.all([
    service.from('player_cards').select('card_type, draft, updated_at, versions:player_card_versions(number, content, created_at)').eq('organization_id', organizationId).eq('directory_person_id', personId)
      .order('number', { referencedTable: 'versions' }),
    loadCardPhotos(service, organizationId, [personId]),
  ])
  if (cards.error) throw cards.error
  type Row = { card_type: string; draft: CardContent; updated_at: string; versions: { number: number; content: CardContent; created_at: string }[] }
  return {
    cards: (cards.data as unknown as Row[]).map((row) => ({
      type: row.card_type, draft: row.draft, updatedAt: row.updated_at, versions: row.versions.map((version) => ({ number: version.number, content: version.content, createdAt: version.created_at })),
    })),
    cardPhotos: photos.map((row) => ({ id: row.id, width: row.width, height: row.height, hasCutout: row.cutout_path !== null, createdAt: row.created_at })),
  }
}
