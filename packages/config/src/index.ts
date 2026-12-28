import { z } from 'zod'

const emptyStringToUndefined = (value: unknown) => (value === '' ? undefined : value)
const optionalSecret = z.preprocess(emptyStringToUndefined, z.string().min(1).optional())
const internalToken = z.preprocess(emptyStringToUndefined, z.string().min(32).optional())
const optionalUrl = z.preprocess(emptyStringToUndefined, z.url().optional())
const postgresUrl = z
  .string()
  .regex(/^postgres(ql)?:\/\//, 'must start with postgres:// or postgresql://')
const optionalPostgresUrl = z.preprocess(emptyStringToUndefined, postgresUrl.optional())
const hostPort = z
  .string()
  .regex(/^[a-zA-Z0-9.-]+:\d{1,5}$/, 'must be a host:port pair')
  .refine(
    (value) => Number(value.slice(value.lastIndexOf(':') + 1)) <= 65_535,
    'must use a valid port',
  )

const ApiEnvironmentBaseSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  API_HOST: z.string().default('0.0.0.0'),
  API_PORT: z.coerce.number().int().min(1).max(65_535).default(4201),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  // Anzahl vertrauenswuerdiger Reverse-Proxys vor der API (Fastify trustProxy als Hop-Zahl). Ohne
  // Wert ist request.ip hinter dem TLS-Proxy dessen Adresse: jedes IP-Rate-Limit wird zu einem
  // einzigen globalen Zaehler, und der Einwilligungs-Hash speichert die Proxy-IP. Eine Hop-Zahl
  // statt "true", damit ein vom Client mitgeschicktes X-Forwarded-For die Adresse nicht faelscht.
  TRUST_PROXY_HOPS: z.preprocess(emptyStringToUndefined, z.coerce.number().int().min(0).max(10).default(0)),
  SUPABASE_URL: optionalUrl,
  SUPABASE_ANON_KEY: optionalSecret,
  SUPABASE_SERVICE_ROLE_KEY: optionalSecret,
  // Optionaler HS256-Override (apps/api/src/auth.ts): ohne diesen Wert verifiziert die API per
  // JWKS gegen SUPABASE_URL, was seit Supabases Umstellung auf asymmetrische Signing Keys
  // (1. Mai 2025) der richtige Standardfall ist -- nicht als production-required listen, sonst
  // wird der falsche, algorithmus-inkompatible Pfad erzwungen.
  SUPABASE_JWT_SECRET: optionalSecret,
  // Plan 036: direkte Postgres-Verbindung (nicht die PostgREST-URL oben) fuer den
  // Migrations-Boot-Hook (packages/db-migrate). Anders als jede andere Verbindung in diesem
  // Projekt kein PostgREST/Auth-Admin-Zugriff, sondern eine volle Postgres-Rolle mit DDL-Rechten.
  DATABASE_URL: optionalPostgresUrl,
  HATCHET_CLIENT_TOKEN: optionalSecret,
  OPENAI_API_KEY: optionalSecret,
  // Der dialogische Vereinsagent nutzt einen eigenen Modellschalter. Ohne OPENAI_API_KEY faellt
  // er kontrolliert auf den lokalen read-only Antworter zurueck; der Browser sieht den Key nie.
  AGENT_LLM_MODEL: z.string().trim().min(1).max(160).default('gpt-5.4-mini'),
  // Bildstil-Effekte laufen standardmaessig lokal ueber Sharp. Das Produktions-Image setzt
  // explizit `gmic`; so bleiben lokale Tests ohne nativen G'MIC-Binary lauffaehig, waehrend der
  // produktive Renderer die kuratierten G'MIC-Rezepte verwendet.
  IMAGE_EFFECTS_PROVIDER: z.enum(['sharp', 'gmic']).default('sharp'),
  GMIC_BINARY: z
    .string()
    .regex(/^[a-zA-Z0-9_./-]+$/)
    .default('gmic'),
  // 'mixpost' widersprach der getroffenen Architekturentscheidung (plans/README.md: Mixpost wird im
  // MVP nicht betrieben, Meta wird direkt angebunden) und wurde in Paket 012 durch 'meta' ersetzt.
  // Ein Einzelwert bleibt gueltig; mehrere aktivierte Provider werden kommagetrennt angegeben.
  // Ob diese Provider echt oder als lokale Testdoubles laufen, ist bewusst eine separate Einstellung.
  PUBLISHING_PROVIDER: z.preprocess(
    (value) =>
      typeof value === 'string'
        ? value
            .split(',')
            .map((entry) => entry.trim())
            .filter(Boolean)
        : value,
    z.array(z.enum(['meta', 'twitter', 'linkedin'])).default(['meta', 'twitter', 'linkedin']),
  ),
  // Fake ist nur ein expliziter, nichtproduktiver Adapter-Modus. `disabled` ist der sichere
  // Produktions-Grundzustand: keine Provider-Credentials erforderlich und kein externer I/O.
  // PUBLISHING_PROVIDER beschreibt ausschliesslich, welche Provider aktiviert sind, nie welche
  // Implementierung verwendet wird.
  PUBLISHING_MODE: z.enum(['disabled', 'fake', 'live']).default('fake'),
  META_APP_ID: optionalSecret,
  META_APP_SECRET: optionalSecret,
  META_GRAPH_VERSION: z.string().default('v21.0'),
  META_OAUTH_REDIRECT_URL: optionalUrl,
  TWITTER_CLIENT_ID: optionalSecret,
  TWITTER_CLIENT_SECRET: optionalSecret,
  TWITTER_OAUTH_REDIRECT_URL: optionalUrl,
  LINKEDIN_CLIENT_ID: optionalSecret,
  LINKEDIN_CLIENT_SECRET: optionalSecret,
  LINKEDIN_OAUTH_REDIRECT_URL: optionalUrl,
  // Paket 022: bootstrappt genau einen Default-Plattform-Admin beim Serverstart, wenn
  // gesetzt. Unset ist ein gueltiger Zustand (noch kein Bootstrap gewuenscht).
  PLATFORM_ADMIN_DEFAULT_EMAIL: optionalSecret,
  // packages/secrets' SecretBox: JSON-Map { "<version>": "<base64 32 bytes>" }. Geparst und
  // validiert in apps/api, nicht hier -- packages/config liest nur die Rohwerte.
  SECRET_BOX_KEYS: optionalSecret,
  SECRET_BOX_CURRENT_KEY_VERSION: optionalSecret,
  // SMTP fuer fachliche Mails wie Einwilligungsanfragen. Account-Einladungen laufen dagegen ueber
  // Supabase Auth und verwenden damit dessen zentral hinterlegten Mail-Provider (z. B. Brevo).
  EMAIL_PROVIDER: z.enum(['fake', 'smtp']).default('fake'),
  SMTP_HOST: optionalSecret,
  SMTP_PORT: z.coerce.number().int().min(1).max(65_535).default(587),
  SMTP_USER: optionalSecret,
  SMTP_PASSWORD: optionalSecret,
  SMTP_FROM: optionalSecret,
  // Basis-URL des Nuxt-Frontends fuer Links in versendeten E-Mails und Auth-Redirects.
  WEB_BASE_URL: optionalUrl,
  // Paket 025: von aussen (Meta) erreichbare Basis-URL der Fastify-API selbst, fuer die
  // kurzlebige Medien-Grant-URL (GET /v1/media-grants/:token). WEB_BASE_URL zeigt auf das
  // Nuxt-Frontend und ist dafuer die falsche Adresse.
  API_PUBLIC_BASE_URL: optionalUrl,
  // Plan 060: Mit diesem Schluessel stoesst der Worker faellige Veroeffentlichungen an. Ohne ihn
  // lehnt die API den internen Aufruf ab, und nichts erscheint von selbst.
  INTERNAL_API_TOKEN: internalToken,
  // Paket 015: Pfeffer fuer den Hash von IP-Adresse/User-Agent bei einer digitalen
  // Einwilligungsantwort -- ohne Pfeffer ist eine IPv4-Adresse trivial rueckrechenbar (2^32
  // moegliche Werte). Eigenes Feld statt SECRET_BOX_KEYS zweckzuentfremden: das ist eine
  // JSON-Map fuer verschluesselte Secrets, kein Klartext-Pfeffer.
  CONSENT_RESPONSE_HASH_PEPPER: optionalSecret,
  // specs/007: Adresse des Matchspace-Dienstes (vom Browser erreichbar) und das gemeinsame Geheimnis
  // fuer die Zugangsmarken. Ohne beides bietet die API Matchspace nicht an.
  MATCHSPACE_URL: optionalUrl,
  MATCHSPACE_SECRET: internalToken,
})

// In production the API cannot start without a real database and token-verification secret.
export const ApiEnvironmentSchema = ApiEnvironmentBaseSchema.superRefine((environment, context) => {
  if (Boolean(environment.MATCHSPACE_URL) !== Boolean(environment.MATCHSPACE_SECRET)) {
    const missing = environment.MATCHSPACE_SECRET ? 'MATCHSPACE_URL' : 'MATCHSPACE_SECRET'
    context.addIssue({ code: 'custom', path: [missing], message: 'MATCHSPACE_URL and MATCHSPACE_SECRET must be set together' })
  }
  if (environment.NODE_ENV === 'production' && environment.PUBLISHING_MODE === 'fake') {
    context.addIssue({
      code: 'custom',
      path: ['PUBLISHING_MODE'],
      message: 'PUBLISHING_MODE must be "disabled" or "live" in production',
    })
  }
  // Die echten Adapter folgen erst in den naechsten beiden Paketen. Ihre Aktivierung im Live-Modus
  // muss daher beim Start fehlschlagen, statt spaeter unbemerkt einen Fake-Erfolg zu melden.
  if (environment.PUBLISHING_MODE === 'live') {
    for (const provider of ['twitter', 'linkedin'] as const) {
      if (environment.PUBLISHING_PROVIDER.includes(provider)) {
        context.addIssue({
          code: 'custom',
          path: ['PUBLISHING_PROVIDER'],
          message: `${provider} is not available in PUBLISHING_MODE=live until its real adapter is implemented`,
        })
      }
    }
  }

  // SmtpEmailSender's constructor already throws on a missing field, but that surfaces as a
  // generic startup crash instead of a clear, field-scoped config validation error -- checked
  // here regardless of NODE_ENV, since EMAIL_PROVIDER=smtp can be used outside production too.
  if (environment.EMAIL_PROVIDER === 'smtp') {
    const requiredSmtpFields = ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASSWORD', 'SMTP_FROM'] as const
    for (const key of requiredSmtpFields) {
      if (!environment[key])
        context.addIssue({
          code: 'custom',
          path: [key],
          message: `${key} is required when EMAIL_PROVIDER=smtp`,
        })
    }
  }

  // Dieselbe field-scoped-statt-generic-crash-Begruendung wie bei EMAIL_PROVIDER=smtp: der
  // OAuth-Callback wuerde sonst erst beim ersten Verbindungsversuch mit einer unklaren Exception
  // scheitern, statt beim Start klar zu benennen, welche Provider-Variable fehlt. Ein Block je
  // Provider, weil jeder unabhaengig von den anderen aktiviert sein kann (Paket 045).
  if (environment.PUBLISHING_MODE === 'live' && environment.PUBLISHING_PROVIDER.includes('meta')) {
    // Client ID/secret are runtime-managed, encrypted provider configuration. Only callback/base
    // URLs stay in deployment configuration because they describe this API's public address.
    const requiredMetaFields = ['META_OAUTH_REDIRECT_URL', 'API_PUBLIC_BASE_URL'] as const
    for (const key of requiredMetaFields) {
      if (!environment[key])
        context.addIssue({
          code: 'custom',
          path: [key],
          message: `${key} is required when PUBLISHING_PROVIDER includes meta`,
        })
    }
  }
  if (
    environment.PUBLISHING_MODE === 'live' &&
    environment.PUBLISHING_PROVIDER.includes('twitter')
  ) {
    const requiredTwitterFields = ['TWITTER_OAUTH_REDIRECT_URL', 'API_PUBLIC_BASE_URL'] as const
    for (const key of requiredTwitterFields) {
      if (!environment[key])
        context.addIssue({
          code: 'custom',
          path: [key],
          message: `${key} is required when PUBLISHING_PROVIDER includes twitter`,
        })
    }
  }
  if (
    environment.PUBLISHING_MODE === 'live' &&
    environment.PUBLISHING_PROVIDER.includes('linkedin')
  ) {
    const requiredLinkedInFields = ['LINKEDIN_OAUTH_REDIRECT_URL', 'API_PUBLIC_BASE_URL'] as const
    for (const key of requiredLinkedInFields) {
      if (!environment[key])
        context.addIssue({
          code: 'custom',
          path: [key],
          message: `${key} is required when PUBLISHING_PROVIDER includes linkedin`,
        })
    }
  }
  // Provider-Secrets liegen verschluesselt in Supabase; ohne den Schluesselring kann
  // loadMetaConfiguration() ein gespeichertes Secret nicht entschluesseln. Ohne diese Pruefung
  // startet ein Live-Container scheinbar erfolgreich und OAuth/Publishing scheitern erst beim
  // ersten Aufruf mit einer unklaren Exception.
  if (environment.PUBLISHING_MODE === 'live') {
    const requiredSecretBoxFields = ['SECRET_BOX_KEYS', 'SECRET_BOX_CURRENT_KEY_VERSION'] as const
    for (const key of requiredSecretBoxFields) {
      if (!environment[key])
        context.addIssue({
          code: 'custom',
          path: [key],
          message: `${key} is required when PUBLISHING_MODE=live`,
        })
    }
  }

  if (environment.NODE_ENV !== 'production') return
  const required = [
    'SUPABASE_URL',
    'SUPABASE_ANON_KEY',
    'SUPABASE_SERVICE_ROLE_KEY',
    'WEB_BASE_URL',
    'CONSENT_RESPONSE_HASH_PEPPER',
    'DATABASE_URL',
  ] as const
  for (const key of required) {
    if (!environment[key])
      context.addIssue({ code: 'custom', path: [key], message: `${key} is required in production` })
  }
  // FakeEmailSender protokolliert die komplette Mail inklusive Einladungslink (mit Rohtoken) --
  // in Produktion waere ein vergessenes EMAIL_PROVIDER=smtp sonst ein stiller Secret-Leak ins
  // Log (beim Geheimnisse-Review dieses Pakets gefunden).
  if (environment.EMAIL_PROVIDER === 'fake') {
    context.addIssue({
      code: 'custom',
      path: ['EMAIL_PROVIDER'],
      message: 'EMAIL_PROVIDER must not be "fake" in production',
    })
  }
})

export type ApiEnvironment = z.infer<typeof ApiEnvironmentSchema>

export function parseApiEnvironment(source: NodeJS.ProcessEnv = process.env): ApiEnvironment {
  return ApiEnvironmentSchema.parse(source)
}

/** Validated worker-only configuration. It intentionally requires service credentials in every environment. */
export const WorkerEnvironmentSchema = z.object({
  SUPABASE_URL: z.url(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),
  // Plan 036: siehe DATABASE_URL-Kommentar in ApiEnvironmentBaseSchema oben.
  DATABASE_URL: postgresUrl,
  HATCHET_CLIENT_TOKEN: z.string().min(1),
  HATCHET_CLIENT_API_URL: z.url().default('http://127.0.0.1:8080'),
  HATCHET_CLIENT_HOST_PORT: hostPort.default('localhost:7077'),
  HATCHET_TLS: z
    .enum(['true', 'false'])
    .default('true')
    .transform((value) => value === 'true'),
  HATCHET_WORKER_SLOTS: z.coerce.number().int().positive().default(8),
  SECRET_BOX_KEYS: z.string().min(1),
  SECRET_BOX_CURRENT_KEY_VERSION: z.string().min(1),
  // Paket 053: Hinweis an den Trainer, wenn der Veo-Abgleich wiederholt scheitert. Dieselben
  // Variablen und derselbe SMTP-Server wie in der API; ohne smtp landet der Hinweis nur im Log.
  EMAIL_PROVIDER: z.enum(['fake', 'smtp']).default('fake'),
  SMTP_HOST: optionalSecret,
  SMTP_PORT: z.coerce.number().int().min(1).max(65_535).default(587),
  SMTP_USER: optionalSecret,
  SMTP_PASSWORD: optionalSecret,
  SMTP_FROM: optionalSecret,
  // Basis-URL des Nuxt-Frontends fuer Links in diesen Mails.
  WEB_BASE_URL: optionalUrl,
  // Plan 060: Adresse der API und derselbe Schluessel wie dort. Fehlen beide, laeuft der Worker
  // weiter, stoesst aber keine Veroeffentlichungen an.
  API_INTERNAL_BASE_URL: optionalUrl,
  INTERNAL_API_TOKEN: internalToken,
}).superRefine((environment, context) => {
  if (Boolean(environment.API_INTERNAL_BASE_URL) !== Boolean(environment.INTERNAL_API_TOKEN)) {
    const missing = environment.INTERNAL_API_TOKEN ? 'API_INTERNAL_BASE_URL' : 'INTERNAL_API_TOKEN'
    context.addIssue({ code: 'custom', path: [missing], message: 'API_INTERNAL_BASE_URL and INTERNAL_API_TOKEN must be set together' })
  }
  if (environment.EMAIL_PROVIDER !== 'smtp') return
  for (const key of ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASSWORD', 'SMTP_FROM'] as const) {
    if (!environment[key]) context.addIssue({ code: 'custom', path: [key], message: `${key} is required when EMAIL_PROVIDER=smtp` })
  }
})

export type WorkerEnvironment = z.infer<typeof WorkerEnvironmentSchema>

/** Parses the worker configuration once, before any external client is created. */
export function parseWorkerEnvironment(source: NodeJS.ProcessEnv = process.env): WorkerEnvironment {
  return WorkerEnvironmentSchema.parse(source)
}
