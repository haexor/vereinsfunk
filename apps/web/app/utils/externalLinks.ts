import { isPublicTeamPagePath } from './publicTeamPage'

/** Was ein Klick in der App oeffnet: eine eigene Seite, den Browser des Geraets oder nichts. */
export type LinkTarget = { in: 'app'; path: string } | { in: 'browser'; url: string } | { in: 'nowhere' }

// Seiten fuer Menschen ohne Konto. In der App fuehrte von dort kein Weg zurueck.
function isPublicReadingPage(path: string): boolean {
  return path === '/app' || path === '/impressum' || path === '/datenschutz' || /^\/(impressum|einwilligung)\//.test(path) || isPublicTeamPagePath(path)
}

/** `page` ist die Adresse der App, `web` die der Browser-Version. */
export function linkTarget(href: string, page: string, web: string): LinkTarget {
  let url: URL
  try {
    url = new URL(href, page)
  } catch {
    return { in: 'nowhere' }
  }
  const { protocol, host } = new URL(page)
  // Nicht ueber origin: unter tauri:// ist er "null".
  const isOwn = (url.protocol === protocol && url.host === host) || url.origin === new URL(web).origin
  if (isOwn) {
    const path = `${url.pathname}${url.search}${url.hash}`
    return isPublicReadingPage(url.pathname) ? { in: 'browser', url: new URL(path, web).toString() } : { in: 'app', path }
  }
  return ['https:', 'mailto:', 'tel:'].includes(url.protocol) ? { in: 'browser', url: url.toString() } : { in: 'nowhere' }
}
