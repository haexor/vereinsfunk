import multipart from '@fastify/multipart'
import cors from '@fastify/cors'
import { parseApiEnvironment } from '@vereinsfunk/config'
import type { StructuredContentGenerator } from '@vereinsfunk/content-engine'
import { HealthSchema, PlatformSettingValueSchemas, UuidSchema } from '@vereinsfunk/contracts'
import { GmicCliImageEffectProvider, type ImageEffectProvider } from '@vereinsfunk/media-processing'
import {
  FakeLinkedInOAuthClient,
  FakeMetaOAuthClient,
  FakePublisher,
  FakeTwitterOAuthClient,
  MetaPublisher,
  RealMetaOAuthClient,
  type LinkedInOAuthClient,
  type MetaOAuthClient,
  type Platform,
  type SocialPublisher,
  type TwitterOAuthClient,
} from '@vereinsfunk/publishing'
import Fastify, { LogController, type FastifyInstance, type FastifyServerOptions } from 'fastify'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { byteaToBuffer, EmbeddedProviderSecretSchema, unwrapEmbeddedSecret } from '@vereinsfunk/secrets'
import { createSecretBoxFromEnvironment } from './secretBox.js'
import { LocalAgentResponder, OpenAiResponsesAgentResponder, type AgentResponder } from './agent.js'
import {
  createAuthGuards,
  SupabasePlatformAdminProvider,
  SupabaseRoleProvider,
  type PlatformAdminProvider,
  type RoleProvider,
} from './auth.js'
import { createEmailSender, type EmailSender } from './email.js'
import { launchVeoLoginBrowser } from './veoBrowser.js'
import { SupabaseModuleStatusProvider, type ModuleStatusProvider } from './moduleStatus.js'
import { SupabaseUploadService } from './mediaUpload.js'
import { createServiceClient, createUserClient } from './supabase.js'
import { registerAccountRoutes } from './routes/account.js'
import { registerAnalyticsRoutes } from './routes/analytics.js'
import { registerAgentRoutes } from './routes/agent.js'
import { registerApprovalRoutes } from './routes/approvals.js'
import { registerChannelQuotaRoutes } from './routes/channelQuotas.js'
import { registerBrandRoutes } from './routes/brand.js'
import { registerBrandWebsiteAnalysisRoutes } from './routes/brandWebsiteAnalysis.js'
import { registerBrandAssetRoutes } from './routes/brandAssets.js'
import { registerChannelOAuthRoutes } from './routes/channelOAuth.js'
import { registerChannelRoutes } from './routes/channels.js'
import { registerClubScheduleRoutes } from './routes/clubSchedule.js'
import { registerCalendarEntryRoutes } from './routes/calendarEntries.js'
import { registerComplianceRoutes } from './routes/compliance.js'
import { registerConsentRoutes } from './routes/consent.js'
import { registerConsentRequestRoutes } from './routes/consentRequests.js'
import { registerConsentPublicRoutes } from './routes/consentPublic.js'
import { registerContentRoutes } from './routes/content.js'
import { registerContentStyleProfileRoutes } from './routes/contentStyleProfiles.js'
import { registerTextWorkshopRoutes } from './routes/textWorkshop.js'
import { registerMediaRoutes } from './routes/media.js'
import { registerContentSignatureBlockRoutes } from './routes/contentSignatureBlocks.js'
import { registerDataSubjectRoutes } from './routes/dataSubjects.js'
import { registerDirectoryRoutes } from './routes/directory.js'
import { registerPersonAssignmentRoutes } from './routes/personAssignments.js'
import { registerImageStyleRoutes } from './routes/imageStyle.js'
import { registerImageStyleWorkshopRoutes } from './routes/imageStyleWorkshop.js'
import { registerImageStyleRenderRoutes } from './routes/imageStyleRender.js'
import { registerIntegrationRoutes } from './routes/integrations.js'
import { registerLlmProviderRoutes } from './routes/llmProviders.routes.js'
import { registerVisionProviderComparisonRoutes } from './routes/visionProviderComparisons.routes.js'
import { registerInvitationRoutes } from './routes/invitations.js'
import { serializeRequest } from './requestLog.js'
import { registerMemberPermissionRoutes } from './routes/memberPermissions.js'
import { registerMemberRoutes } from './routes/members.js'
import { registerPhotoLayoutRoutes } from './routes/photoLayout.js'
import { registerOrganizationRoutes } from './routes/organization.js'
import { registerPlatformAdminRoutes } from './routes/platformAdmin.js'
import { registerPlatformSettingsRoutes } from './routes/platformSettings.js'
import { registerPlatformOrganizationRoutes } from './routes/platformOrganizations.js'
import { registerPlatformSubscriptionRoutes } from './routes/platformSubscriptions.js'
import { registerPlatformPersonaRoutes } from './routes/platformPersonas.routes.js'
import { registerPolicyRoutes } from './routes/policies.js'
import { registerPolicyRuleRoutes } from './routes/policyRules.routes.js'
import { registerMemberReviewTrustRoutes } from './routes/memberReviewTrust.js'
import { registerModuleRoutes } from './routes/modules.js'
import { registerPlayerboardRoutes } from './routes/playerboard/index.js'
import { registerMatchspaceRoutes } from './routes/matchspace.js'
import { registerCardCreatorRoutes } from './routes/cards/index.js'
import { registerPeopleRoutes } from './routes/people.js'
import { registerPostRoutes } from './routes/posts.js'
import { registerPublishingRoutes } from './routes/publishing.js'
import { registerRetentionRoutes } from './routes/retention.js'
import { createRateLimiter } from './routes/shared.js'
import { registerStructureRoutes } from './routes/structure.js'
import { registerSubscriptionRoutes } from './routes/subscriptions.js'
import type {
  ApiRouteContext,
  MediaUploadService,
  SupabaseClientFactory,
  VeoAccess,
} from './routes/context.js'

export type { MediaUploadService, SupabaseClientFactory } from './routes/context.js'

// Injectable the same way orchestrator/uploads/roleProvider already are: routes that create
// an organization or its profile need a real Postgres round-trip (RLS, the owner-limit
// enforced inside create_organization, the responsible-person trigger), which a test should
// fake rather than require a live Supabase instance for `pnpm test`.
export interface BuildAppOptions {
  logger?: boolean
  uploads?: MediaUploadService
  roleProvider?: RoleProvider
  supabaseClients?: SupabaseClientFactory
  platformAdminProvider?: PlatformAdminProvider
  // Paket 051: welche Module im Scope aktiv sind. testSupport.startApp setzt standardmaessig einen
  // Provider mit allen Modulen ein, damit Route-Tests ihre Supabase-Fakes nicht erweitern muessen.
  moduleStatusProvider?: ModuleStatusProvider
  emailSender?: EmailSender
  // Paket 053: Fakes fuer Veo-Anmeldung und Veos Web-API in Route-Tests.
  veo?: Partial<VeoAccess>
  metaOAuthClient?: MetaOAuthClient
  twitterOAuthClient?: TwitterOAuthClient
  linkedinOAuthClient?: LinkedInOAuthClient
  // Paket 025: Ueberschreibung fuer Tests. Ausserhalb von Tests entscheidet PUBLISHING_PROVIDER,
  // welcher echte Adapter je Social-Connection gebaut wird (siehe createPublisherForConnection) --
  // ein MetaPublisher braucht das entschluesselte Connection-Token, kann also nicht einmalig beim
  // Start konstruiert werden wie die anderen Injectables hier.
  publisher?: SocialPublisher
  // Plan 040: Ueberschreibung fuer Tests, analog zu TextGenerationExecutor.generator im Worker --
  // laesst "Persona/Stilprofil testen" ohne echten ausgehenden Fetch testen.
  textGenerator?: StructuredContentGenerator
  // G'MIC ist ein Prozess-Provider und wird deshalb wie Upload-/Publishing-Provider injiziert.
  // Unit- und Route-Tests brauchen so nie ein natives Binary im Testprozess.
  imageEffects?: ImageEffectProvider
  // Paket A des Agenten-Arbeitsplatzes: Tests ersetzen den Provider vollstaendig und brauchen
  // daher weder einen API-Key noch einen ausgehenden HTTP-Aufruf.
  agentResponder?: AgentResponder
}

// Ursprung der Oberflaeche in der App (specs/011): Linux, macOS und iOS, dann Windows und Android.
const NATIVE_APP_ORIGINS = ['tauri://localhost', 'http://tauri.localhost']

// Form der embedded PostgREST-Abfrage in loadMetaConfiguration -- publishing_provider_secrets ist
// null, solange fuer den Provider noch kein Secret hinterlegt wurde.
const MetaProviderConfigurationRowSchema = z.object({
  client_id: z.string(),
  graph_version: z.string().nullable(),
  publishing_provider_secrets: z
    .object({ client_secret_ciphertext: z.string(), key_version: z.string() })
    .nullable(),
})

const AgentLlmProviderSettingSchema = z.object({ value: PlatformSettingValueSchemas.agent_llm_provider_configuration_id })
const AgentLlmProviderConfigurationRowSchema = z.object({
  id: UuidSchema,
  protocol: z.literal('openai'),
  task_kind: z.literal('text_generation'),
  base_url: z.url(),
  model: z.string().trim().min(1).max(120),
  llm_provider_secrets: EmbeddedProviderSecretSchema,
})

/**
 * Erstellt die Fastify-App mit Routen und injizierbaren Providern, ohne einen Port zu binden.
 * Ohne Modulstatus-Override wird die Modulauswahl ueber den Supabase-Service-Client geprueft.
 */
export async function buildApp(options: BuildAppOptions = {}): Promise<FastifyInstance> {
  const environment = parseApiEnvironment()
  const fastifyOptions: FastifyServerOptions = {
    logController: new LogController({ disableRequestLogging: environment.NODE_ENV === 'test' }),
    // Den x-correlation-id-Header nur uebernehmen, wenn er eine UUID ist: request.id landet in
    // uuid-Spalten (audit_events.correlation_id, workflow_outbox, ...). Mit requestIdHeader haette
    // ein beliebiger Header-String jeden Audit-Insert still scheitern lassen.
    requestIdHeader: false,
    // Die oeffentliche Mannschaftsadresse erlaubt Verein- und Abteilungs-Slugs bis 200 Zeichen
    // (PublicTeamAddressSchema); Fastifys Standard von 100 wuerde laengere Segmente schon im
    // Router ablehnen, bevor die Route sie validiert.
    routerOptions: { maxParamLength: 256 },
    // 0 laesst X-Forwarded-For unbeachtet (lokal, Tests); Produktion hinter Traefik setzt 1.
    trustProxy: environment.TRUST_PROXY_HOPS,
    genReqId: (request) => {
      const header = request.headers['x-correlation-id']
      return typeof header === 'string' && UuidSchema.safeParse(header).success ? header : randomUUID()
    },
    logger:
      options.logger === false
        ? false
        : {
            level: environment.LOG_LEVEL,
            serializers: { req: serializeRequest },
            redact: {
              paths: [
                'req.headers.authorization',
                'req.headers.cookie',
                '*.access_token',
                '*.media',
              ],
              censor: '[REDACTED]',
            },
          },
  }
  const app = Fastify(fastifyOptions)
  const roleProvider = options.roleProvider ?? new SupabaseRoleProvider(environment)
  const supabaseClients: SupabaseClientFactory = options.supabaseClients ?? {
    forUser: (accessToken) => createUserClient(environment, accessToken),
    forService: () => createServiceClient(environment),
  }
  const uploads = options.uploads ?? new SupabaseUploadService(() => supabaseClients.forService(), app.log)
  const imageEffects =
    options.imageEffects ??
    (environment.IMAGE_EFFECTS_PROVIDER === 'gmic'
      ? new GmicCliImageEffectProvider({ binary: environment.GMIC_BINARY })
      : undefined)
  const platformAdminProvider =
    options.platformAdminProvider ??
    new SupabasePlatformAdminProvider(() => supabaseClients.forService())
  const moduleStatusProvider =
    options.moduleStatusProvider ??
    new SupabaseModuleStatusProvider(() => supabaseClients.forService())
  const useFakePublishing = environment.PUBLISHING_MODE === 'fake'
  async function loadMetaConfiguration(): Promise<{
    clientId: string
    clientSecret: string
    graphVersion: string
  }> {
    if (environment.PUBLISHING_MODE !== 'live')
      return { clientId: '', clientSecret: '', graphVersion: environment.META_GRAPH_VERSION }
    const service = supabaseClients.forService()
    // Konfiguration und Secret in EINER Abfrage (PostgREST-Embedding ueber die FK auf provider) --
    // zwei getrennte maybeSingle()-Aufrufe liefen in getrennten Snapshots und konnten bei einer
    // Rotation zwischen beiden eine alte Client-ID mit einem neuen Secret kombinieren, obwohl das
    // Update selbst atomar war (upsert_publishing_provider_configuration).
    const result = await service
      .from('publishing_provider_configurations')
      .select(
        'client_id, graph_version, publishing_provider_secrets(client_secret_ciphertext, key_version)',
      )
      .eq('provider', 'meta')
      .maybeSingle()
    if (result.error) throw result.error
    if (!result.data) throw new Error('meta provider is not configured')
    const row = MetaProviderConfigurationRowSchema.parse(result.data)
    if (!row.publishing_provider_secrets) throw new Error('meta provider is not configured')
    return {
      clientId: row.client_id,
      clientSecret: createSecretBoxFromEnvironment(environment).open(
        byteaToBuffer(row.publishing_provider_secrets.client_secret_ciphertext),
        row.publishing_provider_secrets.key_version,
        'publishing-provider:meta',
      ),
      graphVersion: row.graph_version ?? environment.META_GRAPH_VERSION,
    }
  }
  async function getMetaOAuthClient(): Promise<MetaOAuthClient> {
    if (options.metaOAuthClient) return options.metaOAuthClient
    if (environment.PUBLISHING_MODE !== 'live') return new FakeMetaOAuthClient()
    const configuration = await loadMetaConfiguration()
    return new RealMetaOAuthClient({
      appId: configuration.clientId,
      appSecret: configuration.clientSecret,
      graphVersion: configuration.graphVersion,
    })
  }
  // Twitter/LinkedIn koennen ausschliesslich im expliziten Fake-Modus konstruiert werden. Die
  // Konfiguration lehnt ihre Live-Aktivierung ab, solange die echten Adapter noch fehlen.
  const twitterOAuthClient: TwitterOAuthClient =
    options.twitterOAuthClient ?? new FakeTwitterOAuthClient()
  const linkedinOAuthClient: LinkedInOAuthClient =
    options.linkedinOAuthClient ?? new FakeLinkedInOAuthClient()
  const emailSender =
    options.emailSender ??
    // Ohne echten Versand ist der Log die einzige Stelle, an der der Einladungslink (inkl.
    // Rohtoken) ueberhaupt sichtbar wird -- ohne message.text waere die Einladung lokal nicht
    // einloesbar, obwohl sie serverseitig korrekt erzeugt wurde.
    createEmailSender(environment, (message) =>
      app.log.info(
        { to: message.to, subject: message.subject, text: message.text },
        'invitation email (fake provider)',
      ),
    )
  const deploymentAgentResponder: AgentResponder = environment.OPENAI_API_KEY
    ? new OpenAiResponsesAgentResponder({ apiKey: environment.OPENAI_API_KEY, model: environment.AGENT_LLM_MODEL })
    : new LocalAgentResponder()
  // Eine entfernte, deaktivierte oder unvollständige Auswahl darf den Arbeitsplatz nicht
  // unbenutzbar machen -- ebenso wenig ein DB-Lesefehler oder eine kaputte Zeile beim Aufloesen
  // der Auswahl selbst. Alle diese Faelle fallen kontrolliert auf die Deployment-Konfiguration
  // zurueck; nur der eigentliche Chat-Aufruf (unten, einmalig) darf noch durchschlagen.
  async function resolveConfiguredAgentResponder(): Promise<AgentResponder | null> {
    try {
      const service = supabaseClients.forService()
      const setting = await service
        .from('platform_settings')
        .select('value')
        .eq('key', 'agent_llm_provider_configuration_id')
        .maybeSingle()
      if (setting.error) throw setting.error
      // Die Migration legt den Wert als null an. Fehlt die Zeile in einem noch nicht migrierten
      // Deployment, bleibt der bisherige Umgebungsvariablen-Fallback funktional.
      const configuredId = setting.data
        ? AgentLlmProviderSettingSchema.parse(setting.data).value
        : null
      if (!configuredId) return null
      const provider = await service
        .from('llm_provider_configurations')
        .select('id, protocol, task_kind, base_url, model, llm_provider_secrets!inner(api_key_ciphertext, key_version)')
        .eq('id', configuredId)
        .eq('protocol', 'openai')
        .eq('task_kind', 'text_generation')
        .eq('is_active', true)
        .maybeSingle()
      if (provider.error) throw provider.error
      if (!provider.data) return null
      const row = AgentLlmProviderConfigurationRowSchema.parse(provider.data)
      const secret = unwrapEmbeddedSecret(row.llm_provider_secrets)
      const apiKey = createSecretBoxFromEnvironment(environment).open(
        byteaToBuffer(secret.api_key_ciphertext), secret.key_version, row.id,
      )
      return new OpenAiResponsesAgentResponder({ apiKey, model: row.model, baseUrl: row.base_url })
    } catch (error) {
      app.log.warn({ err: error }, 'configured agent llm provider unavailable, falling back to deployment responder')
      return null
    }
  }
  const agentResponder: AgentResponder = options.agentResponder ?? {
    async respond(input) {
      const configured = await resolveConfiguredAgentResponder()
      return (configured ?? deploymentAgentResponder).respond(input)
    },
  }
  const { requireAuth, requirePermission, requirePermissionAnyOf, requirePermissionInAnyScope, requirePlatformAdmin } =
    createAuthGuards(environment, roleProvider, platformAdminProvider, moduleStatusProvider)

  // Paket 025: ein MetaPublisher braucht das entschluesselte Token GENAU dieser Social-Connection
  // (anders als metaOAuthClient oben, das appId/appSecret-Ebene bleibt) -- deshalb keine einmalige
  // Instanz, sondern eine Fabrik je Aufruf. options.publisher ueberschreibt vollstaendig (Tests).
  async function createPublisherForConnection(
    platform: Platform,
    accessToken: string,
    externalAccountId: string,
  ): Promise<SocialPublisher> {
    if (options.publisher) return options.publisher
    switch (platform) {
      case 'instagram':
      case 'facebook':
        if (environment.PUBLISHING_MODE !== 'live') return new FakePublisher()
        return new MetaPublisher({
          graphVersion: (await loadMetaConfiguration()).graphVersion,
          accessToken,
          ...(platform === 'instagram'
            ? { instagramAccountId: externalAccountId }
            : { facebookPageId: externalAccountId }),
        })
      case 'twitter':
      case 'linkedin':
        if (!useFakePublishing)
          throw new Error(`${platform} publisher is not available in live mode`)
        return new FakePublisher()
    }
  }
  const context: ApiRouteContext = {
    environment,
    uploads,
    supabaseClients,
    roleProvider,
    platformAdminProvider,
    moduleStatusProvider,
    emailSender,
    checkRateLimit: createRateLimiter(),
    veo: {
      launchBrowser: options.veo?.launchBrowser ?? launchVeoLoginBrowser,
      fetch: options.veo?.fetch ?? ((input, init) => fetch(input, init)),
    },
    ...(imageEffects ? { imageEffects } : {}),
    getMetaOAuthClient,
    twitterOAuthClient,
    linkedinOAuthClient,
    requireAuth,
    requirePermission,
    requirePermissionAnyOf,
    requirePermissionInAnyScope,
    requirePlatformAdmin,
    createPublisherForConnection,
    ...(options.textGenerator ? { textGenerator: options.textGenerator } : {}),
  }
  // Genau der eine Ursprung, unter dem das Frontend laeuft -- dieselbe Quelle wie fuer die
  // Einladungslinks weiter unten. Vorher stand hier in Entwicklung Port 4200 fest verdrahtet
  // (ein Dev-Server auf einem anderen Port scheiterte still an der Preflight-Pruefung) und in
  // Produktion origin: false, was jeden Cross-Origin-Aufruf verbietet -- damit haette sich das
  // ausgelieferte Frontend selbst ausgesperrt, sobald es nicht unter derselben Herkunft wie die
  // API liegt. WEB_BASE_URL ist in Produktion Pflicht (packages/config), der Fallback greift
  // also nur lokal. Ueber .origin, weil ein abschliessender Slash oder ein Pfad in der
  // Konfiguration sonst gegen den Origin-Header nie matcht und wieder still fehlschluege.
  await app.register(cors, {
    origin: [new URL(environment.WEB_BASE_URL ?? 'http://localhost:4200').origin, ...NATIVE_APP_ORIGINS],
    // @fastify/cors' eigener Default ist 'GET,HEAD,POST' (die CORS-safelisted Methoden) --
    // jede PATCH/PUT/DELETE-Anfrage aus dem echten Browser scheiterte dadurch am Preflight
    // (Access-Control-Allow-Methods liess die angefragte Methode nie zu), obwohl die Route selbst
    // existierte. Betraf u. a. das Umbenennen/Archivieren/Loeschen auf /struktur, Rollenwechsel und
    // Entfernen beim Zugang sowie die neuen Richtlinien-/Befristungsrouten aus Paket 023 (beim
    // manuellen Browser-Test dieses Pakets gefunden). vitest/app.inject() umgeht CORS vollstaendig
    // und deckte das nie auf.
    methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE'],
  })
  await app.register(multipart, { limits: { fileSize: 8 * 1024 * 1024, files: 1 } })

  app.get('/health', async () =>
    HealthSchema.parse({
      status: 'ok',
      service: 'api',
      version: '0.1.0',
      timestamp: new Date().toISOString(),
    }),
  )

  registerContentRoutes(app, context)
  registerContentStyleProfileRoutes(app, context)
  registerTextWorkshopRoutes(app, context)
  registerMediaRoutes(app, context)
  registerAgentRoutes(app, context, agentResponder)

  registerOrganizationRoutes(app, context)
  registerBrandRoutes(app, context)
  registerBrandWebsiteAnalysisRoutes(app, context)
  registerBrandAssetRoutes(app, context)
  registerImageStyleRoutes(app, context)
  registerImageStyleWorkshopRoutes(app, context)
  registerImageStyleRenderRoutes(app, context)
  registerPhotoLayoutRoutes(app, context)
  registerContentSignatureBlockRoutes(app, context)

  // --- Abteilungen, Teams, Mitgliedschaften und Einladungen (Paket 010) ----------------

  registerStructureRoutes(app, context)
  registerMemberRoutes(app, context)
  registerMemberPermissionRoutes(app, context)
  registerInvitationRoutes(app, context)
  registerPolicyRoutes(app, context)
  registerPolicyRuleRoutes(app, context)
  registerMemberReviewTrustRoutes(app, context)
  registerModuleRoutes(app, context)
  registerPlayerboardRoutes(app, context)
  registerMatchspaceRoutes(app, context)
  registerCardCreatorRoutes(app, context)
  registerApprovalRoutes(app, context)
  registerPeopleRoutes(app, context)
  registerPostRoutes(app, context)
  registerPublishingRoutes(app, context)
  registerChannelQuotaRoutes(app, context)
  registerSubscriptionRoutes(app, context)

  registerPlatformAdminRoutes(app, context)
  registerPlatformSettingsRoutes(app, context)
  registerPlatformOrganizationRoutes(app, context)
  registerPlatformSubscriptionRoutes(app, context)

  registerLlmProviderRoutes(app, context)
  registerVisionProviderComparisonRoutes(app, context)
  registerPlatformPersonaRoutes(app, context)

  registerChannelRoutes(app, context)
  registerChannelOAuthRoutes(app, context)

  registerIntegrationRoutes(app, context)

  registerClubScheduleRoutes(app, context)
  registerCalendarEntryRoutes(app, context)

  registerDirectoryRoutes(app, context)
  registerAccountRoutes(app, context)
  registerPersonAssignmentRoutes(app, context)

  registerConsentRoutes(app, context)
  registerConsentRequestRoutes(app, context)
  registerConsentPublicRoutes(app, context)

  registerRetentionRoutes(app, context)
  registerDataSubjectRoutes(app, context)
  registerComplianceRoutes(app, context)

  registerAnalyticsRoutes(app, context)

  // Fastify wirft eigene Fehler mit gesetztem statusCode, bevor ueberhaupt ein Handler laeuft:
  // fehlerhaftes JSON (400), leerer Rumpf (400), unpassender Content-Type (415), zu grosser Rumpf
  // (413). Die wurden hier pauschal zu "500 internal_error" -- der Aufrufer konnte "meine Anfrage
  // war kaputt" nicht von "der Server ist kaputt" unterscheiden, und echte Serverfehler gingen in
  // der Ueberwachung zwischen falsch etikettierten Client-Fehlern unter. Uebernommen wird nur 4xx:
  // ein 5xx aus einer Bibliothek bleibt bewusst generisch, weil error.message Interna tragen kann.
  app.setErrorHandler((error, request, reply) => {
    request.log.warn({ err: error, correlationId: request.id }, 'request rejected')
    const isValidation = error instanceof Error && error.name === 'ZodError'
    const thrownStatus =
      error instanceof Error && 'statusCode' in error && typeof error.statusCode === 'number'
        ? error.statusCode
        : null
    const clientStatus =
      thrownStatus !== null && thrownStatus >= 400 && thrownStatus < 500 ? thrownStatus : null
    const statusCode = isValidation ? 400 : (clientStatus ?? 500)
    return reply.code(statusCode).send({
      error: statusCode === 500 ? 'internal_error' : 'invalid_request',
      correlationId: request.id,
    })
  })

  return app
}
