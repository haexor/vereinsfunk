// `startsWith('/')` allein reicht nicht: Browser normalisieren Rueckwaertsschraegstriche
// wie Vorwaertsschraegstriche, wodurch z. B. "/\evil.example" ausserhalb der eigenen
// Origin landet (CWE-601 Open Redirect). Deshalb ueber die echte URL-Origin pruefen.
export function resolveSafeRedirect(candidate: unknown, fallback = '/'): string {
  if (typeof candidate !== 'string' || !candidate) return fallback
  try {
    const here = new URL(window.location.href)
    const resolved = new URL(candidate, here)
    // "/.//evil.example" bleibt in der Origin, ergibt aber den Pfad "//evil.example" -- fuer
    // window.location ein anderer Host.
    // Nicht ueber origin: unter tauri:// ist er "null" (specs/011).
    if (resolved.protocol !== here.protocol || resolved.host !== here.host || resolved.pathname.startsWith('//')) return fallback
    return `${resolved.pathname}${resolved.search}${resolved.hash}`
  } catch {
    return fallback
  }
}
