// Was die App im Browser zu einer Person ablegt: Sitzung (supabase-js), angefangene Beitraege
// (textWorkshopDraft.ts) und Ansichten der Veo-Auswertung (playerboardVeoPlayers.ts).
// Die Marke der Gruppe raeumt forgetBrands() auf.
const PERSONAL_KEYS = [/^sb-.+-auth-token/, /^vf:text-draft:/, /^vereinsfunk\.veo\./]

/** Beim Abmelden: Auf einem geteilten Geraet findet die naechste Person nichts von der vorherigen. */
export function forgetDeviceTraces(storage: Storage | undefined = globalThis.localStorage): void {
  try {
    if (!storage) return
    const keys = Array.from({ length: storage.length }, (_, index) => storage.key(index) ?? '')
    for (const key of keys) if (PERSONAL_KEYS.some((pattern) => pattern.test(key))) storage.removeItem(key)
  } catch {
    // Gesperrter Speicher: dort liegt auch nichts.
  }
}
