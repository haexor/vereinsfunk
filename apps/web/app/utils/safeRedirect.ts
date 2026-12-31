// `startsWith('/')` allein reicht nicht: Browser normalisieren Rueckwaertsschraegstriche
// wie Vorwaertsschraegstriche, wodurch z. B. "/\evil.example" ausserhalb der eigenen
// Origin landet (CWE-601 Open Redirect). Deshalb ueber die echte URL-Origin pruefen.
export function resolveSafeRedirect(candidate: unknown, fallback = '/'): string {
  if (typeof candidate !== 'string' || !candidate) return fallback
  try {
    const resolved = new URL(candidate, window.location.origin)
    // "/.//evil.example" bleibt in der Origin, ergibt aber den Pfad "//evil.example" -- fuer
    // window.location ein anderer Host.
    if (resolved.origin !== window.location.origin || resolved.pathname.startsWith('//')) return fallback
    return `${resolved.pathname}${resolved.search}${resolved.hash}`
  } catch {
    return fallback
  }
}
