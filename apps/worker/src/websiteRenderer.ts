import { OutboundFetchError } from '@vereinsfunk/outbound-fetch'
import { chromium } from 'playwright'
import { z } from 'zod'
import { assertNavigableUrl, newGuardedContext } from './browserGuard.js'
import { proxiedLaunchOptions, startOutboundProxy } from './outboundProxy.js'
import { captureScreenshot } from './screenshotCapture.js'
import { classifyOutboundFetchError, WorkflowExecutionError } from './workflows.js'

export interface LogoCandidate {
  url: string
  score: number
  /**
   * Ein Logo kann direkt im HTML als <svg> stehen, ohne eine eigene Bild-URL zu haben. Das
   * Markup wird ausschliesslich durch processBrandLogoUpload weiterverarbeitet und dort vor dem
   * Speichern mit der SVG-Allowlist bereinigt. `url` bleibt als stabile, nachvollziehbare
   * Kandidatenkennung erhalten; sie wird fuer Inline-SVGs nie aus dem Netz geladen.
   */
  inlineSvg?: string | undefined
}

// Validiert das Ergebnis von page.evaluate(scoreLogoCandidates), bevor der Worker es anfasst --
// siehe die Verteidigung-in-der-Tiefe-Anmerkung an scoreLogoCandidates: eine fremde Seite kann
// globale Built-ins ueberschreiben, wodurch das serialisierte Ergebnis auch strukturell von
// LogoCandidate[] abweichen kann, nicht nur einzelne url-Werte betreffen.
const LogoCandidateSchema: z.ZodType<LogoCandidate> = z.object({
  url: z.string().min(1),
  score: z.number().finite(),
  inlineSvg: z.string().min(1).optional(),
})
const LogoCandidatesSchema = z.array(LogoCandidateSchema)

export interface WebsiteRenderResult {
  screenshotBase64: string
  screenshotMediaType: 'image/png' | 'image/jpeg'
  /** Nach Score absteigend sortiert (siehe scoreLogoCandidates). og:image/Favicon sind reine
   *  Fallback-Kandidaten mit einem fixen, niedrigen Score und stehen immer am Ende, unabhaengig
   *  vom Score echter DOM-Treffer. Der Aufrufer versucht der Reihe nach, bis eine Datei
   *  tatsaechlich als Logo taugt (siehe brandWebsiteAnalysis.ts). */
  logoCandidates: readonly LogoCandidate[]
  /** Aus getComputedStyle gelesen, nie geraten. null, wenn keine Ueberschrift/kein body existiert. */
  detectedFontFamily: string | null
}

export interface WebsiteRenderer {
  render(url: string): Promise<WebsiteRenderResult>
}

const NAVIGATION_TIMEOUT_MS = 15_000
const VIEWPORT = { width: 1280, height: 900 }
// Eine Obergrenze fuer die Kandidatenliste: der Aufrufer laedt jeden Eintrag der Reihe nach
// herunter und dekodiert ihn. Dank Scoring (statt reiner Selektor-Reihenfolge) darf die Grenze
// grosszuegiger sein, ohne dass eine Sponsorenleiste im Header die guten Kandidaten verdraengt.
const MAX_LOGO_CANDIDATES_TO_ATTEMPT = 10

/**
 * Bewertet jedes moegliche Logo-Bild rein anhand des DOM (keine Vision-/Farb-Analyse). Laeuft im
 * Seitenkontext ueber page.evaluate(scoreLogoCandidates) -- Playwright serialisiert die Funktion
 * per toString() und fuehrt sie im Browser aus, deshalb darf sie ausschliesslich auf Werte
 * zugreifen, die sie selbst im Funktionskoerper deklariert (keine Modul-Konstanten/Imports).
 * Exportiert, damit Regressionstests sie isoliert per page.setContent()+page.evaluate() gegen
 * Fixture-HTML pruefen koennen, ohne echte Websites zu laden.
 */
export function scoreLogoCandidates(): LogoCandidate[] {
  const LOGO_PATTERN = /logo/i
  // \b vor "ad-": ohne Wortgrenze matcht die Substring-Regex sonst zufaellig in Vereinsnamen wie
  // "Radsportverein" (rad-...) oder "Pfadfinder" (pfad-...) -- haeufig bei einem Dateinamen wie
  // "pfad-logo.png" ohne dass irgendein Sponsor-/Social-Bezug besteht.
  const SPONSOR_PATTERN =
    /sponsor|partner|werbung|anzeige|\bad-|banner|facebook|instagram|whatsapp|twitter|linkedin|youtube|tiktok|social/i

  const normalize = (raw: string): string | null => {
    try {
      return new URL(raw, location.href).href
    } catch {
      return null
    }
  }

  const scores = new Map<string, LogoCandidate>()
  const record = (url: string, score: number) => {
    const existing = scores.get(url)
    if (existing === undefined || score > existing.score) scores.set(url, { url, score })
  }

  // Manche Templates legen das Vereinswappen nicht als <img>, sondern als Hintergrund des
  // sichtbaren Header-/Hero-Bereichs ab. Das ist bei Jimdo besonders verbreitet. Wir lesen nur
  // markennahe Bereiche aus, nicht pauschal jedes CSS-Hintergrundbild der Seite: Letzteres wuerde
  // Beitragsfotos, Texturen und Button-Icons zu sehr beguenstigen.
  const backgroundImageUrls = (backgroundImage: string): string[] => {
    const urls: string[] = []
    const pattern = /url\(\s*(['"]?)(.*?)\1\s*\)/g
    for (const match of backgroundImage.matchAll(pattern)) {
      const url = normalize(match[2] ?? '')
      if (url) urls.push(url)
    }
    return urls
  }
  const backgroundSelector =
    'header, nav, [class*="header" i], [id*="header" i], [class*="logo" i], [id*="logo" i]'
  for (const element of Array.from(document.querySelectorAll<HTMLElement>(backgroundSelector))) {
    const ownText = `${element.className} ${element.id}`
    const inHeaderOrNav =
      element.matches('header, nav') ||
      element.closest('header, nav') !== null ||
      /header/i.test(ownText)
    const inLogoContainer =
      /logo/i.test(ownText) || element.closest('[class*="logo" i], [id*="logo" i]') !== null
    const rect = element.getBoundingClientRect()
    const isVisible = rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.top < innerHeight
    if (!isVisible || (!inHeaderOrNav && !inLogoContainer)) continue

    let score = 0
    if (inHeaderOrNav) score += 2
    if (inLogoContainer) score += 2
    // Ein sichtbarer Marken-Hintergrund ist ein sinnvoller Kandidat, aber bleibt hinter einem
    // expliziten <img class="logo"> mit Home-Link. So behandeln wir Header-Fotos als Fallback,
    // ohne sie mit dem in diesem Template verwendeten Wappenbild zu verwechseln.
    score += 1
    for (const url of backgroundImageUrls(getComputedStyle(element).backgroundImage))
      record(url, score)
    for (const url of backgroundImageUrls(getComputedStyle(element, '::before').backgroundImage))
      record(url, score)
    for (const url of backgroundImageUrls(getComputedStyle(element, '::after').backgroundImage))
      record(url, score)
  }

  const selector =
    'header img, nav img, [class*="logo" i] img, img[alt*="logo" i], img[class*="logo" i], img[id*="logo" i]'
  for (const img of Array.from(document.querySelectorAll<HTMLImageElement>(selector))) {
    if (!img.src) continue
    const url = normalize(img.src)
    if (!url) continue

    const ownText = `${img.className} ${img.id} ${img.alt}`
    const hrefRaw = img.closest('a')?.getAttribute('href')
    // hrefRaw fliesst mit ein, weil ein generisch benanntes Icon (kein "sponsor"/"social" in
    // class/id/alt/src) oft erst am Linkziel als Social-Icon erkennbar ist, z.B. ein <img
    // class="icon"> innerhalb eines <a href="https://instagram.com/verein">.
    const combinedText = `${ownText} ${img.src} ${hrefRaw ?? ''}`

    // Ein Logo-Signal aus den eigenen Attributen (class/id/alt) sticht einen Sponsor-/Social-Treffer
    // in Dateiname oder Linkziel aus -- SPONSOR_PATTERN ist eine Substring-Regex und matcht sonst
    // auch auf einem echten Logo mit zufaelligem Treffer (z.B. "/partner-verein-logo.png") oder
    // einem Logo, das auf die eigene Facebook-Seite statt die Startseite verlinkt.
    const ownSignalsLogo = LOGO_PATTERN.test(ownText)
    // Nur ein eindeutiges Sponsor-/Social-Signal OHNE eigenes Logo-Signal schliesst den Kandidaten
    // komplett aus statt ihn nur abzuwerten -- ein solches Bild als Vereinslogo herunterzuladen
    // waere schlechter als gar keins, und eine reine Abwertung verhindert das nicht, wenn alle
    // anderen Kandidaten am Download scheitern.
    if (!ownSignalsLogo && SPONSOR_PATTERN.test(combinedText)) continue

    let score = 0
    if (ownSignalsLogo) score += 3
    if (img.parentElement?.closest('[class*="logo" i], [id*="logo" i]')) score += 2
    if (img.closest('header, nav')) score += 2
    const hrefUrl = hrefRaw ? normalize(hrefRaw) : null
    if (hrefUrl) {
      const parsed = new URL(hrefUrl)
      if (parsed.origin === location.origin && (parsed.pathname === '/' || parsed.pathname === ''))
        score += 2
    }
    // Mehrere Geschwister-Bilder sind ein rein strukturelles, schwaches Signal (Sponsorenzeile,
    // aber auch z.B. ein Sprachumschalter mit Flaggen-Icons) -- nur eine Abwertung, kein
    // Ausschluss, damit ein echtes Logo mit starken eigenen Signalen trotzdem gewinnt.
    if (img.parentElement && img.parentElement.querySelectorAll(':scope > img').length >= 3)
      score -= 3

    record(url, score)
  }

  // Manche Vereinsseiten, etwa ballschule-chemnitz.de, betten die Vereinsmarke direkt als SVG
  // im Header ein. Es gibt in diesem Fall keine Bild-URL, die der bisherige img-only-Scan haette
  // finden koennen. Nur SVGs mit einem expliziten Logo-Container werden erfasst, damit die
  // zahlreichen UI-Icons moderner Seiten nicht zu Logo-Kandidaten werden.
  const inlineSvgSelector =
    '[class*="logo" i] svg, [id*="logo" i] svg, svg[class*="logo" i], svg[id*="logo" i]'
  let inlineSvgIndex = 0
  for (const svg of Array.from(document.querySelectorAll<SVGSVGElement>(inlineSvgSelector))) {
    const ownText = `${svg.getAttribute('class') ?? ''} ${svg.id} ${svg.getAttribute('aria-label') ?? ''}`
    const logoContainer = svg.closest('[class*="logo" i], [id*="logo" i]')
    const ownSignalsLogo = LOGO_PATTERN.test(ownText)
    if (!ownSignalsLogo && !logoContainer) continue

    let score = 0
    if (ownSignalsLogo) score += 3
    if (logoContainer) score += 2
    if (svg.closest('header, nav')) score += 2
    const hrefRaw = svg.closest('a')?.getAttribute('href')
    const hrefUrl = hrefRaw ? normalize(hrefRaw) : null
    if (hrefUrl) {
      const parsed = new URL(hrefUrl)
      if (parsed.origin === location.origin && (parsed.pathname === '/' || parsed.pathname === ''))
        score += 2
    }

    // Die Kennung ist nur zur lokalen Deduplizierung/Sortierung bestimmt. Der Downloader nutzt
    // bei inlineSvg ausschliesslich das Markup und macht keinen Request auf diese Pseudo-URL.
    const key = `inline-svg-${inlineSvgIndex++}`
    scores.set(key, { url: `${location.href}#${key}`, score, inlineSvg: svg.outerHTML })
  }

  const ranked = Array.from(scores.values()).sort((a, b) => b.score - a.score)

  // Fallbacks werden absichtlich NICHT in die Sortierung einbezogen, sondern immer ans Ende
  // angehaengt: selbst ein stark abgewerteter DOM-Kandidat (Sponsorenbild) ist ein besserer
  // Download-Versuch als og:image/Favicon. Der Score dient hier nur der Beobachtbarkeit.
  const seen = new Set(ranked.map((candidate) => candidate.url))
  const ogImageRaw =
    document.querySelector<HTMLMetaElement>('meta[property="og:image"]')?.getAttribute('content') ??
    null
  const ogImage = ogImageRaw ? normalize(ogImageRaw) : null
  if (ogImage && !seen.has(ogImage)) {
    ranked.push({ url: ogImage, score: -100 })
    seen.add(ogImage)
  }
  // Alle Icon-Links, die groesste deklarierte Kantenlaenge zuerst. Das erste `rel~=icon` ist auf
  // vielen Seiten ein 16x16/32x32-Favicon, waehrend ein apple-touch-icon (meist 180x180) oder ein
  // groesseres PNG-Icon als Wappen deutlich schaerfer ist; zu kleine Dateien lehnt ohnehin
  // processBrandLogoUpload ab (Mindestkante), der Downloader probiert dann den naechsten.
  const iconLinks = Array.from(
    document.querySelectorAll<HTMLLinkElement>(
      'link[rel~="icon"], link[rel~="apple-touch-icon"], link[rel~="apple-touch-icon-precomposed"]',
    ),
  )
    .map((link, index) => {
      const sizes = (link.getAttribute('sizes') ?? '').toLowerCase()
      let edge = sizes.includes('any') ? 10_000 : 0
      for (const match of sizes.matchAll(/(\d+)x(\d+)/g)) edge = Math.max(edge, Number(match[1]))
      if (edge === 0 && /apple-touch-icon/i.test(link.getAttribute('rel') ?? '')) edge = 180
      return { href: link.getAttribute('href'), edge, index }
    })
    .sort((a, b) => b.edge - a.edge || a.index - b.index)
  let iconRank = 0
  for (const link of iconLinks) {
    const icon = link.href ? normalize(link.href) : null
    if (!icon || seen.has(icon)) continue
    ranked.push({ url: icon, score: -101 - iconRank++ })
    seen.add(icon)
  }

  // Verteidigung in der Tiefe: page.evaluate() laeuft in der Haupt-Welt der fremden Seite, nicht
  // isoliert -- ein Skript dieser Seite kann globale Built-ins wie Map/Array.from ueberschreiben
  // (beobachtet auf einer echten Vereinsseite mit veralteten Polyfills) und dadurch einen
  // kaputten Eintrag erzeugen. Der Aufrufer bricht daran zwar nicht (jeder Download-Versuch ist
  // ohnehin einzeln abgesichert), aber ein Kandidat ohne echte URL ist niemals brauchbar.
  return ranked.filter((candidate) => typeof candidate.url === 'string' && candidate.url.length > 0)
}

/**
 * Rendert die Startseite eines Vereins per echtem, headless Chromium (Paket 048). Die
 * SSRF-Pruefung laeuft dreifach: vor der Navigation (assertNavigableUrl), je Sub-Request der Seite
 * selbst (guardOutboundRequests) und je Verbindung (outboundProxy.ts, auch fuer Umleitungen) --
 * Playwrights eigenes Networking laeuft nicht durch fetch()/fetchPublicUrl(). Schrift- und
 * Logo-Kandidaten werden deterministisch aus dem DOM gelesen, nie von der Vision-KI geraten (siehe
 * packages/content-engine/visionAnalysis.ts).
 */
export class PlaywrightWebsiteRenderer implements WebsiteRenderer {
  async render(url: string): Promise<WebsiteRenderResult> {
    try {
      await assertNavigableUrl(url)
    } catch (error) {
      if (error instanceof OutboundFetchError) throw classifyOutboundFetchError(error)
      throw error
    }

    const proxy = await startOutboundProxy()
    const browser = await chromium.launch(proxiedLaunchOptions(proxy.server)).catch(async (error: unknown) => {
      await proxy.close()
      throw error
    })
    try {
      // Eigener Context statt browser.newPage(), damit der Guard fuer jede Seite darin gilt --
      // auch fuer ein per window.open() geoeffnetes Fenster (siehe guardOutboundRequests).
      const context = await newGuardedContext(browser, { viewport: VIEWPORT })
      const page = await context.newPage()
      try {
        await page.goto(url, { waitUntil: 'domcontentloaded', timeout: NAVIGATION_TIMEOUT_MS })
      } catch {
        throw new WorkflowExecutionError('website_unreachable', true)
      }
      // Above-the-fold layout/Web-Fonts brauchen nach domcontentloaded noch einen Moment.
      await page.waitForTimeout(500)

      const screenshot = await captureScreenshot((type, quality) =>
        page.screenshot(type === 'png' ? { type } : { type, quality: quality ?? 90 }),
      )
      const rawLogoCandidates = await page.evaluate(scoreLogoCandidates)
      const parsedLogoCandidates = LogoCandidatesSchema.safeParse(rawLogoCandidates)
      const logoCandidates = parsedLogoCandidates.success ? parsedLogoCandidates.data : []
      const detectedFontFamily = await page.evaluate(() => {
        const heading = document.querySelector<HTMLElement>('h1, h2') ?? document.body
        return heading ? getComputedStyle(heading).fontFamily || null : null
      })

      return {
        screenshotBase64: screenshot.buffer.toString('base64'),
        screenshotMediaType: screenshot.mediaType,
        logoCandidates: logoCandidates.slice(0, MAX_LOGO_CANDIDATES_TO_ATTEMPT),
        detectedFontFamily,
      }
    } finally {
      await browser.close().finally(() => proxy.close())
    }
  }
}
