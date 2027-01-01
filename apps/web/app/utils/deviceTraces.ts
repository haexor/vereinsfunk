import { deviceStorage, type DeviceStorage } from './deviceStorage'
import { voidPendingCodes } from './emailCode'

// Was die App im Browser zu einer Person ablegt: Sitzung (supabase-js), angefangene Beitraege
// (textWorkshopDraft.ts), eine angeforderte Anmelde-Mail (emailCode.ts) und Ansichten der Veo-Auswertung (playerboardVeoPlayers.ts).
// Die Marke der Gruppe raeumt forgetBrands() auf.
const SESSION_KEYS = /^sb-.+-auth-token/
const PERSONAL_KEYS = /^(vf:text-draft:|vereinsfunk\.veo\.)/

/**
 * Beim Abmelden: Auf einem geteilten Geraet findet die naechste Person nichts von der vorherigen.
 * Mit keepSession bleibt nur die Anmeldung, solange das Loeschen des Kontos noch einen Versuch braucht.
 */
export function forgetDeviceTraces({ keepSession = false } = {}): void {
  voidPendingCodes()
  try {
    const storage = deviceStorage() as DeviceStorage | undefined
    if (!storage) return
    const keys = Array.from({ length: storage.length }, (_, index) => storage.key(index) ?? '')
    for (const key of keys) if (PERSONAL_KEYS.test(key) || (!keepSession && SESSION_KEYS.test(key))) storage.removeItem(key)
  } catch {
    // Gesperrter Speicher: dort liegt auch nichts.
  }
}
