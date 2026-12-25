const CACHE_NAME = 'vf-logos'

// Der Pfad traegt den Hash des Inhalts, ein geaendertes Logo bekommt also einen neuen Schluessel.
const cacheKey = (objectPath: string) => `/vf-logos/${objectPath}`

// Der Speicher ist nur eine Beschleunigung: ohne HTTPS gibt es ihn nicht, in manchen privaten
// Fenstern lehnt er ab. Das Logo kommt dann aus dem Netz.
async function openCache(): Promise<Cache | null> {
  try {
    return globalThis.caches ? await globalThis.caches.open(CACHE_NAME) : null
  } catch {
    return null
  }
}

export async function loadLogo(objectPath: string, download: (objectPath: string) => Promise<Blob>): Promise<Blob> {
  const cache = await openCache()
  const stored = await cache?.match(cacheKey(objectPath)).catch(() => undefined)
  if (stored) return stored.blob()
  const file = await download(objectPath)
  await cache?.put(cacheKey(objectPath), new Response(file)).catch(() => undefined)
  return file
}

export async function clearLogoCache(): Promise<void> {
  await globalThis.caches?.delete(CACHE_NAME).catch(() => undefined)
}
