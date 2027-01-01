import tailwindcss from '@tailwindcss/vite'

export default defineNuxtConfig({
  // Bausteine Shadcn* und Ui* samt ihrer Rollen-Tokens; die Werte dazu setzt main.css (DESIGN.md).
  extends: ['@haex-space/ui'],
  compatibilityDate: '2026-08-02',
  // specs/011: Die App liefert die Oberflaeche ohne Server aus.
  ssr: process.env.VEREINSFUNK_APP_BUILD !== 'true',
  devtools: { enabled: true },
  // Tailwind 4 laeuft als Vite-Plugin. @nuxtjs/tailwindcss gibt es nur fuer v3.
  // @matchspace/viewer kommt als TypeScript-Quelle und startet einen Worker (specs/007).
  vite: { plugins: [tailwindcss()], optimizeDeps: { exclude: ['@matchspace/viewer'] } },
  build: { transpile: ['@matchspace/viewer'] },
  css: ['~/assets/css/main.css'],
  // Paket 057: Anmeldung per Link, ohne Passwoerter -- alte Lesezeichen landen auf der Anmeldung.
  // Paket 053, PR 4: playerboard.de war vorher das eigenstaendige playerboard -- dessen Adressen
  // stecken noch in Lesezeichen und als redirect-Ziel in Anmeldelinks. Ohne Weiterleitung endet die
  // Anmeldung angemeldet auf einer 404 (die Middleware laesst den Pfad mit Sitzung durch).
  routeRules: {
    '/passwort-vergessen': { redirect: { to: '/anmelden', statusCode: 301 } },
    '/login': { redirect: { to: '/', statusCode: 301 } },
    '/callback': { redirect: { to: '/auth/callback', statusCode: 301 } },
    '/start': { redirect: { to: '/', statusCode: 301 } },
    '/profile': { redirect: { to: '/profil', statusCode: 301 } },
    '/invite': { redirect: { to: '/', statusCode: 301 } },
    '/t/**': { redirect: { to: '/playerboard', statusCode: 301 } },
  },
  // components/ui haelt die shadcn-vue-Bausteine; ohne pathPrefix: false hiesse
  // <SelectTrigger> sonst <UiSelectSelectTrigger> (Ordnerpfad wird sonst zum Praefix).
  // extensions: ['vue'] haelt *.ts-Dateien aus dem Component-Scan raus -- Nuxt wuerde sonst
  // versuchen, sie als Komponente mit Default-Export zu laden.
  components: [
    { path: '~/components/ui', pathPrefix: false, extensions: ['vue'] },
    '~/components',
  ],
  app: {
    head: {
      title: 'Vereinsfunk — Social Media, das mitspielt',
      htmlAttrs: { lang: 'de' },
      meta: [
        { name: 'description', content: 'Social-Media-Planung für Sportvereine' },
        { name: 'theme-color', content: '#122820' },
      ],
      // Selbst gehostet statt fonts.googleapis.com (Paket 013): kein Drittanbieter-Aufruf mehr
      // bei jedem Seitenaufruf. Alle vier kuratierten Familien werden global geladen, damit die
      // Live-Vorschau auf /marke jede Kombination sofort korrekt darstellen kann -- siehe
      // packages/domain/src/fonts.ts fuer die Registry, die diese Liste widerspiegelt.
      link: [
        { rel: 'stylesheet', href: '/fonts/manrope/manrope.css' },
        { rel: 'stylesheet', href: '/fonts/dm-sans/dm-sans.css' },
        { rel: 'stylesheet', href: '/fonts/space-grotesk/space-grotesk.css' },
        { rel: 'stylesheet', href: '/fonts/karla/karla.css' },
      ],
    },
  },
  runtimeConfig: {
    public: {
      apiBase: process.env.NUXT_PUBLIC_API_BASE ?? 'http://localhost:4201',
      // Nur fuer die App noetig (specs/011): dort ist der eigene Ursprung keine erreichbare Adresse.
      webBaseUrl: process.env.NUXT_PUBLIC_WEB_BASE_URL ?? '',
      supabaseUrl: process.env.NUXT_PUBLIC_SUPABASE_URL ?? '',
      supabaseAnonKey: process.env.NUXT_PUBLIC_SUPABASE_ANON_KEY ?? '',
    },
  },
  // ci.yml prueft Typen bereits separat nativ per `pnpm typecheck`. Ein zweiter vue-tsc-Lauf
  // hier ist im Docker-Image-Build (apps/web/Dockerfile) unter QEMU-arm64-Emulation ein
  // Kandidat fuer Worker-Thread-Haenger -- daher dort per SKIP_TYPECHECK abgeschaltet.
  typescript: { typeCheck: process.env.SKIP_TYPECHECK !== 'true', strict: true },
})
