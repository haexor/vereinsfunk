/**
 * Adresse der Browser-Version, fuer Links, die jemand ausserhalb der App oeffnet (specs/011). In der App
 * ist der eigene Ursprung keine erreichbare Adresse, dort nennt NUXT_PUBLIC_WEB_BASE_URL sie.
 */
export function webUrl(path: string): URL {
  return new URL(path, useRuntimeConfig().public.webBaseUrl || window.location.origin)
}
