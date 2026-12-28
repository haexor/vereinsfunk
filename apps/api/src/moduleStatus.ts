import { AppModuleSchema, ModuleBlockingPublicationSchema, type ModuleBlockingPublication, type ScopeLevel } from '@vereinsfunk/contracts'
import { appModules, resolveEnabledModules, type AppModule, type ModuleLayers, type ResolvedModules } from '@vereinsfunk/domain'
import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import type { PermissionScope } from './auth.js'

// Paket 051, PR 2: die Modulauswahl eines Vereins in einem Rutsch -- Tarif plus alle
// policy_settings-Zeilen mit enabled_modules. Aufgeloest wird in TS (resolveEnabledModules), damit
// die Oberflaeche zusaetzlich erfaehrt, WO ein Modul abgeschaltet wurde. SQL-Gegenstueck fuer RLS
// und fuer den Claim einer Veroeffentlichung ist authz.module_enabled(); beide folgen derselben
// Regel (Tarif ∩ Verein ∩ Abteilung ∩ Mannschaft, kein Abo = Tarif schraenkt nichts ein).
export interface OrganizationModuleSettings extends ScopeLevelIndex<readonly AppModule[]> {
  planModules: readonly AppModule[] | null
}

/** Je-Ebene-Zeilen eines Vereins: Vereinszeile sowie Abteilungs- und Mannschaftszeilen nach ID. */
export interface ScopeLevelIndex<T> {
  organization: T | null
  departmentById: ReadonlyMap<string, T>
  teamById: ReadonlyMap<string, T>
}

/**
 * Indiziert Zeilen einer Je-Ebene-Tabelle (scope, department_id, team_id) nach Ebene. Von
 * Modulauswahl und PlayerBoard-Einstellungen geteilt, die beide alle Ebenen eines Vereins in einer
 * Abfrage laden.
 */
export function indexByScopeLevel<R extends { scope: ScopeLevel; department_id?: string | null; team_id?: string | null }, T>(
  rows: readonly R[],
  value: (row: R) => T,
): ScopeLevelIndex<T> {
  const organization = rows.find((row) => row.scope === 'organization')
  return {
    organization: organization ? value(organization) : null,
    departmentById: new Map(rows.filter((row) => row.scope === 'department').map((row) => [row.department_id!, value(row)])),
    teamById: new Map(rows.filter((row) => row.scope === 'team').map((row) => [row.team_id!, value(row)])),
  }
}

/** Die eigene Zeile genau einer Ebene, ohne Vererbung; null, wenn die Ebene keine hat. */
export function ownScopeLevelValue<T>(index: ScopeLevelIndex<T>, scope: ScopeLevel, scopeId: string): T | null {
  if (scope === 'organization') return index.organization
  return (scope === 'department' ? index.departmentById.get(scopeId) : index.teamById.get(scopeId)) ?? null
}

const ModuleListSchema = z.array(AppModuleSchema)
const SubscriptionRowSchema = z.object({ subscription_plans: z.object({ included_modules: ModuleListSchema }) })
const ModuleRowSchema = z.object({
  scope: z.enum(['organization', 'department', 'team']),
  department_id: z.string().nullable(),
  team_id: z.string().nullable(),
  enabled_modules: ModuleListSchema,
})

/**
 * Laedt und validiert Tarif und explizite Modulauswahl aller Ebenen eines Vereins.
 * Fehlendes Abo und fehlende Auswahl bleiben null bzw. fehlen in den Maps (keine Einschraenkung).
 * Datenbank- und Schemafehler werden an den Aufrufer weitergegeben.
 */
export async function loadOrganizationModuleSettings(client: SupabaseClient, organizationId: string): Promise<OrganizationModuleSettings> {
  const [subscription, rows] = await Promise.all([
    client.from('organization_subscriptions').select('subscription_plans(included_modules)').eq('organization_id', organizationId).maybeSingle(),
    client.from('policy_settings').select('scope, department_id, team_id, enabled_modules').eq('organization_id', organizationId).not('enabled_modules', 'is', null),
  ])
  if (subscription.error) throw subscription.error
  if (rows.error) throw rows.error
  const moduleRows = z.array(ModuleRowSchema).parse(rows.data)
  return {
    planModules: subscription.data ? SubscriptionRowSchema.parse(subscription.data).subscription_plans.included_modules : null,
    ...indexByScopeLevel(moduleRows, (row) => row.enabled_modules),
  }
}

/**
 * Stellt die Modulschichten eines Scopes zusammen; fehlende Auswahlen werden als null vererbt.
 * Bei einer Mannschaft muss der Aufrufer deren departmentId mitgeben, damit ihre Auswahl gilt.
 */
export function moduleLayersFor(settings: OrganizationModuleSettings, scope: { departmentId?: string | null; teamId?: string | null }): ModuleLayers {
  return {
    planModules: settings.planModules,
    organization: settings.organization,
    department: scope.departmentId ? (settings.departmentById.get(scope.departmentId) ?? null) : null,
    team: scope.teamId ? (settings.teamById.get(scope.teamId) ?? null) : null,
  }
}

/** Nimmt Module, die dieser Server nicht anbietet (Matchspace ohne Dienst), aus jedem Tarif, auch aus keinem. */
export function withoutUnoffered(settings: OrganizationModuleSettings, unoffered: readonly AppModule[]): OrganizationModuleSettings {
  if (unoffered.length === 0) return settings
  return { ...settings, planModules: (settings.planModules ?? appModules).filter((module) => !unoffered.includes(module)) }
}

export function unofferedModules(environment: { MATCHSPACE_URL?: string | undefined }): readonly AppModule[] {
  return environment.MATCHSPACE_URL ? [] : ['matchspace']
}

export interface ModuleStatusProvider {
  /** Liefert aktive Module und die jeweils erste blockierende Ebene fuer den Scope. */
  modulesForScope(scope: PermissionScope): Promise<ResolvedModules>
}

// Ueber den Service-Client wie SupabasePlatformAdminProvider: organization_subscriptions ist fuer
// Abteilungs- und Mannschaftsrollen nicht lesbar, die Modulpruefung muss fuer sie aber genauso
// greifen. Aufgerufen wird erst, nachdem requirePermission die Rolle im Scope bestaetigt hat.
export class SupabaseModuleStatusProvider implements ModuleStatusProvider {
  /** Uebernimmt die Service-Client-Fabrik fuer Modulabfragen nach erfolgreicher Rollenpruefung. */
  constructor(private readonly forService: () => SupabaseClient, private readonly unoffered: readonly AppModule[] = []) {}

  /**
   * Schneidet die Modulauswahl aller Scope-Ebenen ueber den Service-Client.
   * Loest bei einem Team ohne departmentId zuerst dessen Abteilung innerhalb des Vereins auf.
   */
  async modulesForScope(scope: PermissionScope): Promise<ResolvedModules> {
    const client = this.forService()
    let departmentId = scope.departmentId ?? null
    if (scope.teamId && !departmentId) {
      const team = await client.from('teams').select('department_id').eq('id', scope.teamId).eq('organization_id', scope.organizationId).maybeSingle()
      if (team.error) throw team.error
      departmentId = (team.data?.department_id as string | undefined) ?? null
    }
    const settings = withoutUnoffered(await loadOrganizationModuleSettings(client, scope.organizationId), this.unoffered)
    return resolveEnabledModules(moduleLayersFor(settings, { departmentId, teamId: scope.teamId ?? null }))
  }
}

// DETAIL von module_has_active_publications ist eine JSON-Liste {publicationId, postId} -- geworfen
// von set_scope_enabled_modules(), update_subscription_plan() und dem Trigger auf
// organization_subscriptions. Faellt das Parsen aus, bleibt es bei der Ablehnung ohne Liste.
export function parseBlockingPublications(details: string | undefined): ModuleBlockingPublication[] {
  try {
    const parsed = z.array(ModuleBlockingPublicationSchema).safeParse(JSON.parse(details ?? ''))
    return parsed.success ? parsed.data : []
  } catch {
    return []
  }
}
