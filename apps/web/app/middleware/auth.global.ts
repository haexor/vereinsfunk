import { isNativeApp } from '../utils/nativeApp'
import { isLegacyPublicTeamPagePath, isPublicTeamPagePath } from '../utils/publicTeamPage'

// /einladung ist bewusst oeffentlich: die Seite selbst entscheidet je nach Session, ob sie
// sofort annimmt oder zu /registrieren bzw. /anmelden weiterleitet (siehe pages/einladung.vue).
// /plattform-admin-einladung ist aus demselben Grund oeffentlich (siehe
// pages/plattform-admin-einladung.vue): die eingeladene Person ist vor der Annahme weder
// Vereinsmitglied noch Plattform-Admin und muss die Seite erreichen, bevor der
// Onboarding-Redirect unten oder die Plattform-Admin-Weiche (Zeile 34) greift.
// Paket 020: /impressum und /datenschutz sind die Rechtstexte von Vereinsfunk als Produkt --
// exakter Pfad, damit /datenschutz/anfragen (die authentifizierte Betroffenenanfragen-Seite)
// weiterhin geschuetzt bleibt.
// specs/011: /konto-loeschen verlangen die App-Stores ohne Anmeldung. Angemeldet loescht dort auch,
// wer keinen Verein hat und deshalb nicht bis /profil kommt.
const publicPaths = new Set(['/anmelden', '/registrieren', '/passwort-neu', '/auth/callback', '/einladung', '/plattform-admin-einladung', '/impressum', '/datenschutz', '/konto-loeschen', '/zurueck-zur-app'])
// Paket 015: /einwilligung/[token] und /einwilligung/widerruf/[token] haben kein Vereinskonto als
// Zielgruppe (Erziehungsberechtigte) -- Praefix statt exaktem Pfad, weil das Token Teil der Route ist.
// Mit Schraegstrich, sonst trifft das Praefix auch /einwilligungen (die authentifizierte
// Verwaltungsseite, gefunden im Code-Review). Paket 020: /impressum/[organizationId] ist das
// oeffentliche Impressum eines einzelnen Vereins, verlinkt aus dessen Instagram-/Facebook-Bio --
// ebenfalls ohne Vereinskonto als Zielgruppe.
const publicPathPrefixes = ['/einwilligung/', '/impressum/']
// Paket 052, PR 4: die oeffentliche Mannschaftsseite /mannschaft/{verein}/{abteilung}/{mannschaft} --
// exaktes Muster, siehe utils/publicTeamPage.ts.

export default defineNuxtRouteMiddleware(async (to) => {
  // Die fruehere zweiteilige Mannschaftsadresse liefert nichts mehr und leitet nicht um: fuer alle
  // Besucher 404, nie die Anmeldung (die sonst nach dem Login ebenfalls ins Leere liefe).
  if (isLegacyPublicTeamPagePath(to.path)) throw createError({ statusCode: 404, statusMessage: 'Not found' })
  if (publicPaths.has(to.path) || publicPathPrefixes.some((prefix) => to.path.startsWith(prefix)) || isPublicTeamPagePath(to.path)) return

  // Die eigentliche Sitzung existiert nur clientseitig (supabase.client.ts). Serverseitig
  // verlaesst sich die Middleware deshalb ausschliesslich auf den Cookie-Hinweis -- nur ein
  // Hinweis, keine Sicherheitspruefung; echte Durchsetzung liegt in RLS und in der Fastify-API.
  // Clientseitig zaehlt allein die echte Sitzung: der Hinweis wird dort erst nach dem naechsten
  // Auth-Ereignis geschrieben und darf eine bestehende Sitzung nicht auf /anmelden umleiten.
  if (import.meta.server) {
    const hasSessionHint = useCookie<boolean | null>('sb-session').value
    if (!hasSessionHint) return navigateTo({ path: '/anmelden', query: { redirect: to.fullPath } })
    return
  }

  // specs/011: Die App konnte nicht starten und zeigt den Hinweis statt der Seite; die Adresse bleibt fuer den naechsten Versuch.
  if (isNativeApp() && useAppStart().problem.value) return

  // Beim ersten Seitenaufruf hat der Server die angefragte Seite schon gerendert. Ein Wechsel auf ein
  // anderes Layout waehrend der Hydration liesse die Seite leer -- dann laedt der Browser das Ziel neu.
  const options = useNuxtApp().isHydrating && !isNativeApp() ? { external: true, replace: true } : undefined
  const session = await useSession()
  if (!session.value) return navigateTo({ path: '/anmelden', query: { redirect: to.fullPath } }, options)

  // Der Plattform-Admin ist der Betreiber, kein Vereinsnutzer: sein Konto kann seit
  // 2026080602_platform_admin_separation.sql ueberhaupt keine Vereinsmitgliedschaft mehr
  // halten. Damit hat es weder in der Vereinsoberflaeche noch im Onboarding-Wizard etwas
  // verloren -- der gesamte Vereinsteil der App liegt hinter dieser Weiche.
  if (session.value.isPlatformAdmin) {
    if (!to.path.startsWith('/plattform-admin')) return navigateTo('/plattform-admin', options)
    return
  }
  if (to.path.startsWith('/plattform-admin')) return navigateTo('/', options)

  if (to.path !== '/onboarding' && session.value.scopes.length === 0) return navigateTo('/onboarding', options)
})
