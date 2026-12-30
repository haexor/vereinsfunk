import { hasPermission, permissionModule, type Permission, type PermissionModule, type Grant } from '@vereinsfunk/authorization'
import type { ApiEnvironment } from '@vereinsfunk/config'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { createRemoteJWKSet, customFetch, jwtVerify, type FetchImplementation, type JWTVerifyGetKey } from 'jose'
import { GRANT_COLUMNS, toGrant, type GrantRow } from './grants.js'
import type { ModuleStatusProvider } from './moduleStatus.js'
import { createUserClient, fetchAllRowsForIds, notExpiredFilter } from './supabase.js'
import type { AppModule } from '@vereinsfunk/domain'

declare module 'fastify' {
  interface FastifyRequest {
    auth?: { userId: string; accessToken: string }
    platformAdmin?: { isDefaultAdmin: boolean }
  }
}

export interface PermissionScope {
  organizationId: string
  departmentId?: string
  teamId?: string
}

export interface RoleProvider {
  rolesForScope(auth: { userId: string; accessToken: string }, scope: PermissionScope): Promise<readonly Grant[]>
  // Optional: ein Aufrufer mit mehreren Scopes derselben Anfrage (z. B. GET /v1/organizations/:id/members
  // ueber alle Abteilungen/Teams) kann damit die drei Mitgliedschaftstabellen gebuendelt statt
  // einmal je Scope aufloesen.
  // Optional, damit bestehende RoleProvider-Testdoubles, die nur rolesForScope implementieren, gueltig
  // bleiben -- siehe resolveRolesForScopes (services/scopeAuthorization.ts) fuer den Fallback ohne diese Methode.
  rolesForScopes?(
    auth: { userId: string; accessToken: string },
    scopes: readonly PermissionScope[],
  ): Promise<ReadonlyMap<string, readonly Grant[]>>
}

// Stabiler Schluessel je Scope, u. a. fuer rolesByScopeKey (routes/members.ts) und die Map, die
// rolesForScopes zurueckgibt -- beide muessen denselben Schluessel fuer denselben Scope bilden.
export function permissionScopeKey(scope: PermissionScope): string {
  if (scope.teamId) return `team:${scope.teamId}`
  if (scope.departmentId) return `department:${scope.departmentId}`
  return 'organization'
}

// Supabase legt seit 1. Mai 2025 neue Projekte standardmaessig mit asymmetrischen JWT Signing Keys
// an (RS256 im Dashboard-Default, der lokale CLI-Stack signiert mit ES256) und raet inzwischen
// explizit vom alten Shared-Secret ab. SUPABASE_JWT_SECRET bleibt als expliziter Override fuer
// Tests (deterministisch selbst signierte Tokens ohne Netzwerkzugriff) sowie fuer Projekte, die
// bewusst beim Legacy-HS256-Secret geblieben sind; jeder andere Fall verifiziert per JWKS gegen
// den Auth-Server, algorithmusunabhaengig. Ein frueherer reiner HS256-Pfad wies dort jeden echten
// Token mit Algorithmus-Mismatch ab -- 401 auf jeden authentifizierten Endpunkt.
function verifyAccessToken(environment: ApiEnvironment, jwks: JWTVerifyGetKey | undefined) {
  return async (accessToken: string): Promise<{ userId: string }> => {
    if (environment.SUPABASE_JWT_SECRET) {
      const { payload } = await jwtVerify(accessToken, new TextEncoder().encode(environment.SUPABASE_JWT_SECRET), {
        algorithms: ['HS256'],
      })
      if (typeof payload.sub !== 'string' || payload.sub.length === 0) throw new Error('token has no subject')
      return { userId: payload.sub }
    }
    if (!jwks) throw new Error('neither SUPABASE_JWT_SECRET nor SUPABASE_URL is configured')
    const { payload } = await jwtVerify(accessToken, jwks)
    if (typeof payload.sub !== 'string' || payload.sub.length === 0) throw new Error('token has no subject')
    return { userId: payload.sub }
  }
}

export class SupabaseRoleProvider implements RoleProvider {
  // clientFactory: gleiches Injektionsmuster wie jwksFetch in createAuthGuards, hier fuers
  // Ersetzen des Supabase-Clients in Tests (Zaehlen der .from()-Aufrufe fuer rolesForScopes, ohne
  // eine echte Supabase-Instanz zu brauchen).
  constructor(
    private readonly environment: ApiEnvironment,
    private readonly clientFactory: (environment: ApiEnvironment, accessToken: string) => SupabaseClient = createUserClient,
  ) {}

  async rolesForScope(auth: { userId: string; accessToken: string }, scope: PermissionScope): Promise<readonly Grant[]> {
    const client = this.clientFactory(this.environment, auth.accessToken)
    const notExpired = notExpiredFilter()
    const roles: Grant[] = []

    const organizationRoles = await client
      .from('organization_memberships')
      .select(GRANT_COLUMNS)
      .eq('organization_id', scope.organizationId)
      .eq('user_id', auth.userId)
      .or(notExpired)
    if (organizationRoles.error) throw organizationRoles.error
    roles.push(...organizationRoles.data.map(toGrant))

    if (scope.departmentId) {
      const departmentRoles = await client
        .from('department_memberships')
        .select(GRANT_COLUMNS)
        .eq('department_id', scope.departmentId)
        .eq('user_id', auth.userId)
        .or(notExpired)
      if (departmentRoles.error) throw departmentRoles.error
      roles.push(...departmentRoles.data.map(toGrant))
    }

    if (scope.teamId) {
      const teamRoles = await client
        .from('team_memberships')
        .select(GRANT_COLUMNS)
        .eq('team_id', scope.teamId)
        .eq('user_id', auth.userId)
        .or(notExpired)
      if (teamRoles.error) throw teamRoles.error
      roles.push(...teamRoles.data.map(toGrant))
    }

    return roles
  }

  // Statt einer Abfrage je Scope werden die drei Mitgliedschaftstabellen nach ID gebuendelt
  // gelesen. Die ID-Bloecke bleiben bei 100: PostgREST kodiert .in()-Werte in der URL; eine
  // ungebremste Team-/Abteilungsliste wuerde sonst Gateway-Grenzen ueberschreiten. Jede Gruppe
  // wird zudem paginiert, damit Supabase' max_rows=1000 keine Rollen still unterschlaegt.
  async rolesForScopes(
    auth: { userId: string; accessToken: string },
    scopes: readonly PermissionScope[],
  ): Promise<ReadonlyMap<string, readonly Grant[]>> {
    const client = this.clientFactory(this.environment, auth.accessToken)
    const notExpired = notExpiredFilter()
    const organizationIds = Array.from(new Set(scopes.map((scope) => scope.organizationId)))
    const departmentIds = Array.from(new Set(scopes.flatMap((scope) => (scope.departmentId ? [scope.departmentId] : []))))
    const teamIds = Array.from(new Set(scopes.flatMap((scope) => (scope.teamId ? [scope.teamId] : []))))

    const [organizationRows, departmentRows, teamRows] = await Promise.all([
      fetchAllRowsForIds<{ organization_id: string } & GrantRow>(organizationIds, (batch, from, to) =>
        client.from('organization_memberships').select(`organization_id, ${GRANT_COLUMNS}`).in('organization_id', batch).eq('user_id', auth.userId).or(notExpired).order('id', { ascending: true }).range(from, to),
      ),
      fetchAllRowsForIds<{ department_id: string } & GrantRow>(departmentIds, (batch, from, to) =>
        client.from('department_memberships').select(`department_id, ${GRANT_COLUMNS}`).in('department_id', batch).eq('user_id', auth.userId).or(notExpired).order('id', { ascending: true }).range(from, to),
      ),
      fetchAllRowsForIds<{ team_id: string } & GrantRow>(teamIds, (batch, from, to) =>
        client.from('team_memberships').select(`team_id, ${GRANT_COLUMNS}`).in('team_id', batch).eq('user_id', auth.userId).or(notExpired).order('id', { ascending: true }).range(from, to),
      ),
    ])

    const rolesByOrganizationId = groupRolesBy(organizationRows, (row) => row.organization_id)
    const rolesByDepartmentId = groupRolesBy(departmentRows, (row) => row.department_id)
    const rolesByTeamId = groupRolesBy(teamRows, (row) => row.team_id)

    const result = new Map<string, readonly Grant[]>()
    for (const scope of scopes) {
      result.set(permissionScopeKey(scope), [
        ...(rolesByOrganizationId.get(scope.organizationId) ?? []),
        ...(scope.departmentId ? (rolesByDepartmentId.get(scope.departmentId) ?? []) : []),
        ...(scope.teamId ? (rolesByTeamId.get(scope.teamId) ?? []) : []),
      ])
    }
    return result
  }
}

function groupRolesBy<T extends GrantRow>(rows: readonly T[], keyOf: (row: T) => string): Map<string, Grant[]> {
  const grouped = new Map<string, Grant[]>()
  for (const row of rows) {
    const key = keyOf(row)
    const list = grouped.get(key)
    if (list) list.push(toGrant(row))
    else grouped.set(key, [toGrant(row)])
  }
  return grouped
}

// Orthogonal zu RoleProvider/PermissionScope: ein Plattform-Admin ist keiner Organisation
// zugeordnet. Die Tabelle platform_admins hat keinerlei Grant/Policy fuer authenticated
// (siehe 2026080502_platform_administration.sql) -- nur der Service-Role-Client kommt heran.
export interface PlatformAdminProvider {
  statusFor(userId: string): Promise<{ isPlatformAdmin: boolean; isDefaultAdmin: boolean }>
}

export class SupabasePlatformAdminProvider implements PlatformAdminProvider {
  constructor(private readonly forService: () => SupabaseClient) {}

  async statusFor(userId: string): Promise<{ isPlatformAdmin: boolean; isDefaultAdmin: boolean }> {
    const result = await this.forService()
      .from('platform_admins')
      .select('is_default_admin')
      .eq('user_id', userId)
      .maybeSingle()
    if (result.error) throw result.error
    return { isPlatformAdmin: result.data !== null, isDefaultAdmin: result.data?.is_default_admin === true }
  }
}

/**
 * Prueft fuer bereits per Rolle gewaehrte Permissions die Module im Scope
 * (Tarif ∩ Verein ∩ Abteilung ∩ Mannschaft). Erst nach der Rollenpruefung aufrufen,
 * damit Unberechtigte nichts ueber die Modulauswahl erfahren.
 * Eine Rahmen-Permission erlaubt den Aufruf ohne Abfrage; sonst muss mindestens ein Modul
 * aktiv sein. Liefert das blockierende Modul oder null. Ohne Antwort, damit auch Aufrufer
 * ausserhalb einer Route (Agenten-Vorschlaege) dieselbe Regel nutzen.
 */
export async function findDisabledModule(
  moduleStatusProvider: ModuleStatusProvider,
  grantedPermissions: readonly Permission[],
  scope: PermissionScope,
): Promise<Exclude<PermissionModule, 'core'> | null> {
  const modules = grantedPermissions.map((permission) => permissionModule[permission])
  if (modules.includes('core')) return null
  const { enabled } = await moduleStatusProvider.modulesForScope(scope)
  if (modules.some((module) => (enabled as readonly string[]).includes(module))) return null
  return modules.find((module): module is Exclude<PermissionModule, 'core'> => module !== 'core') ?? null
}

/** Erstellt Authentifizierungs-, Rollen- und Modulpruefungen mit gemeinsamem JWKS-Cache. */
export function createAuthGuards(
  environment: ApiEnvironment,
  roleProvider: RoleProvider,
  platformAdminProvider: PlatformAdminProvider,
  moduleStatusProvider: ModuleStatusProvider,
  // jwksFetch: gleiches Injektionsmuster wie fetchImpl in @vereinsfunk/outbound-fetch, hier fuers Ersetzen des
  // JWKS-Abrufs in Tests -- keine echte Supabase-Instanz noetig, um die Verifikation zu pruefen.
  options: { jwksFetch?: FetchImplementation } = {},
) {
  // Einmal pro Server-/Test-App-Instanz gebaut, nicht pro Request: createRemoteJWKSet cached die
  // abgerufenen Schluessel intern, was nur greift, wenn dieselbe Instanz wiederverwendet wird.
  const jwks = environment.SUPABASE_URL
    ? createRemoteJWKSet(
        new URL('/auth/v1/.well-known/jwks.json', environment.SUPABASE_URL),
        options.jwksFetch ? { [customFetch]: options.jwksFetch } : undefined,
      )
    : undefined
  const verify = verifyAccessToken(environment, jwks)

  const requireAuth = async (request: FastifyRequest, reply: FastifyReply): Promise<boolean> => {
    const header = request.headers.authorization
    const accessToken = header?.startsWith('Bearer ') ? header.slice('Bearer '.length) : undefined
    if (!accessToken) {
      reply.code(401).send({ error: 'unauthorized', correlationId: request.id })
      return false
    }
    try {
      const { userId } = await verify(accessToken)
      request.auth = { userId, accessToken }
      return true
    } catch {
      reply.code(401).send({ error: 'unauthorized', correlationId: request.id })
      return false
    }
  }

  /** Prueft Anmeldung, Scope-Rolle und Modul; sendet bei Ablehnung 401 oder 403 und liefert false. */
  const requirePermission = async (
    request: FastifyRequest,
    reply: FastifyReply,
    permission: Permission,
    scope: PermissionScope,
  ): Promise<boolean> => {
    if (!request.auth) {
      reply.code(401).send({ error: 'unauthorized', correlationId: request.id })
      return false
    }
    const roles = await roleProvider.rolesForScope(request.auth, scope)
    if (!hasPermission(roles, permission)) {
      reply.code(403).send({ error: 'forbidden', correlationId: request.id })
      return false
    }
    return requireModulesOf(request, reply, [permission], scope)
  }

  /** Sendet bei einem abgeschalteten Modul (findDisabledModule) 403 module_disabled und liefert false. */
  const requireModulesOf = async (
    request: FastifyRequest,
    reply: FastifyReply,
    grantedPermissions: readonly Permission[],
    scope: PermissionScope,
  ): Promise<boolean> => {
    const disabledModule = await findDisabledModule(moduleStatusProvider, grantedPermissions, scope)
    if (!disabledModule) return true
    reply.code(403).send({ error: 'module_disabled', module: disabledModule, correlationId: request.id })
    return false
  }

  // Plan 045, PR 0 Schritt 3: GET /v1/consents braucht ein zweites, aehnlich strenges Tor --
  // wer ein Foto anhaengen und eine Box markieren darf (post.edit), muss beim Verknuepfen auch
  // sehen koennen, welche Einwilligungen fuer diese Abteilung ueberhaupt existieren, nicht nur
  // eine Vereinsverwaltung (consent.manage). Betreiberentscheidung, siehe Migrationskommentar.
  /** Erlaubt den Aufruf, wenn mindestens eine Alternative sowohl per Rolle als auch Modul gilt. */
  const requirePermissionAnyOf = async (
    request: FastifyRequest,
    reply: FastifyReply,
    permissions: readonly Permission[],
    scope: PermissionScope,
  ): Promise<boolean> => {
    if (!request.auth) {
      reply.code(401).send({ error: 'unauthorized', correlationId: request.id })
      return false
    }
    const roles = await roleProvider.rolesForScope(request.auth, scope)
    const granted = permissions.filter((permission) => hasPermission(roles, permission))
    if (granted.length === 0) {
      reply.code(403).send({ error: 'forbidden', correlationId: request.id })
      return false
    }
    return requireModulesOf(request, reply, granted, scope)
  }

  /** Ein Recht in irgendeinem der Bereiche, etwa den Gruppen einer Person. Liefert den passenden, sonst null nach 403. */
  const requirePermissionInAnyScope = async (
    request: FastifyRequest,
    reply: FastifyReply,
    permissions: readonly Permission[],
    scopes: readonly PermissionScope[],
  ): Promise<PermissionScope | null> => {
    if (!request.auth) {
      reply.code(401).send({ error: 'unauthorized', correlationId: request.id })
      return null
    }
    let disabledModule: AppModule | null = null
    for (const scope of scopes) {
      const roles = await roleProvider.rolesForScope(request.auth, scope)
      const granted = permissions.filter((permission) => hasPermission(roles, permission))
      if (granted.length === 0) continue
      const disabled = await findDisabledModule(moduleStatusProvider, granted, scope)
      if (!disabled) return scope
      disabledModule = disabled
    }
    reply.code(403).send(disabledModule ? { error: 'module_disabled', module: disabledModule, correlationId: request.id } : { error: 'forbidden', correlationId: request.id })
    return null
  }

  const requirePlatformAdmin = async (request: FastifyRequest, reply: FastifyReply): Promise<boolean> => {
    if (!request.auth) {
      reply.code(401).send({ error: 'unauthorized', correlationId: request.id })
      return false
    }
    const status = await platformAdminProvider.statusFor(request.auth.userId)
    if (!status.isPlatformAdmin) {
      reply.code(403).send({ error: 'forbidden', correlationId: request.id })
      return false
    }
    request.platformAdmin = { isDefaultAdmin: status.isDefaultAdmin }
    return true
  }

  return { requireAuth, requirePermission, requirePermissionAnyOf, requirePermissionInAnyScope, requirePlatformAdmin }
}
