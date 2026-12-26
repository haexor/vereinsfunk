import {
  CreateDirectoryPersonRequestSchema,
  DirectoryPersonStatusSchema,
  ProfileSchema,
  UpdateDirectoryPersonRequestSchema,
  UpdateProfileRequestSchema,
  UuidSchema,
} from '@vereinsfunk/contracts'
import { deriveIsMinor } from '@vereinsfunk/member-directory'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { DIRECTORY_PERSON_COLUMNS, mapDirectoryPersonRow } from '../apiMappers.js'
import type { ApiRouteContext } from './context.js'
import { createAuditRecorder } from './shared.js'
import { isAnyMemberOfOrganization, resolveDirectoryScope, toPermissionScope } from '../services/scopeAuthorization.js'
import { fetchAllRows } from '../supabase.js'

/**
 * `isMinor` aus der Anfrage darf den Schutz nur anheben, nie senken. Ohne diese Klammer koennte
 * ein Aufrufer eine Person mit Geburtsjahr 2015 als `isMinor: false` anlegen und damit die
 * strengere Freigaberoute umgehen -- derselbe
 * wiederkehrende Fund wie bei den security-definer-RPCs aus 011/012: sicherheitsrelevante Werte
 * leitet der Server selbst her, statt sie vom Aufrufer zu uebernehmen. Ohne bekanntes Geburtsjahr
 * gibt es nichts herzuleiten, dann zaehlt die Angabe.
 */
function resolveIsMinor(requested: boolean | undefined, birthYear: number | null, referenceYear: number): boolean {
  const derived = birthYear != null ? deriveIsMinor(birthYear, referenceYear) : false
  return derived || (requested ?? false)
}

export function registerDirectoryRoutes(app: FastifyInstance, context: ApiRouteContext): void {
  const { requireAuth, requirePermission, supabaseClients } = context
  const recordAuditEvent = createAuditRecorder(supabaseClients)

  // --- Paket 014: Mitgliederverzeichnis ------------------------------------------------------

  app.get('/v1/organizations/:id/directory-people', async (request, reply) => {
    if (!(await requireAuth(request, reply))) return
    const params = z.object({ id: UuidSchema }).parse(request.params)
    const query = z
      .object({
        departmentId: UuidSchema.optional(), teamId: UuidSchema.optional(), status: DirectoryPersonStatusSchema.optional(),
        // z.stringbool() statt z.coerce.boolean(): letzteres ist Boolean(value), und damit ist
        // jeder nicht-leere String wahr -- '?isMinor=false' haette genau die Minderjaehrigen
        // geliefert, die es ausschliessen sollte.
        isMinor: z.stringbool().optional(),
      })
      .parse(request.query)
    const client = supabaseClients.forUser(request.auth!.accessToken)
    const visible = await fetchAllRows<Record<string, unknown>>((from, to) => {
      let builder = client
        .from('directory_people')
        .select(DIRECTORY_PERSON_COLUMNS)
        .eq('organization_id', params.id)
      if (query.departmentId) builder = builder.eq('department_id', query.departmentId)
      if (query.teamId) builder = builder.eq('team_id', query.teamId)
      if (query.status) builder = builder.eq('status', query.status)
      if (query.isMinor !== undefined) builder = builder.eq('is_minor', query.isMinor)
      return builder.order('last_name').order('first_name').order('id').range(from, to)
    })
    return reply.code(200).send(visible.map(mapDirectoryPersonRow))
  })

  app.post('/v1/organizations/:id/directory-people', async (request, reply) => {
    if (!(await requireAuth(request, reply))) return
    const params = z.object({ id: UuidSchema }).parse(request.params)
    const input = CreateDirectoryPersonRequestSchema.parse(request.body)
    const client = supabaseClients.forUser(request.auth!.accessToken)
    // Ueber die Service Role: RLS zeigt einer reinen Mannschaftsrolle weder teams noch departments.
    const scope = await resolveDirectoryScope(supabaseClients.forService(), params.id, input.departmentId ?? null, input.teamId ?? null)
    if (scope === null) return reply.code(400).send({ error: 'invalid_request', correlationId: request.id })
    if (!(await requirePermission(request, reply, 'directory.read', scope))) return
    if (input.profileId && !(await isAnyMemberOfOrganization(client, input.profileId, params.id))) {
      return reply.code(400).send({ error: 'profile_not_a_member', correlationId: request.id })
    }
    const referenceYear = new Date().getFullYear()
    const isMinor = resolveIsMinor(input.isMinor, input.birthYear ?? null, referenceYear)
    const status = input.status ?? 'active'
    const insert = await supabaseClients
      .forService()
      .from('directory_people')
      .insert({
        organization_id: params.id, department_id: input.departmentId ?? null, team_id: input.teamId ?? null,
        first_name: input.firstName, last_name: input.lastName, birth_year: input.birthYear ?? null,
        is_minor: isMinor, status, joined_at: input.joinedAt ?? null,
        email: input.email ?? null, profile_id: input.profileId ?? null,
      })
      .select(DIRECTORY_PERSON_COLUMNS)
      .single()
    if (insert.error) throw insert.error
    await recordAuditEvent(request, {
      organizationId: params.id, action: 'directory_person.created', entityType: 'directory_people', entityId: insert.data.id as string,
      metadata: { departmentId: input.departmentId ?? null, teamId: input.teamId ?? null },
    })
    return reply.code(201).send(mapDirectoryPersonRow(insert.data))
  })

  app.patch('/v1/directory-people/:id', async (request, reply) => {
    if (!(await requireAuth(request, reply))) return
    const params = z.object({ id: UuidSchema }).parse(request.params)
    const input = UpdateDirectoryPersonRequestSchema.parse(request.body)
    const client = supabaseClients.forUser(request.auth!.accessToken)
    const existing = await client.from('directory_people').select('organization_id, department_id, team_id, birth_year, is_minor, profile_id').eq('id', params.id).maybeSingle()
    if (existing.error) throw existing.error
    if (!existing.data) return reply.code(404).send({ error: 'not_found', correlationId: request.id })
    const currentScope = toPermissionScope(existing.data.organization_id as string, existing.data.department_id as string | null, existing.data.team_id as string | null)
    if (!(await requirePermission(request, reply, 'directory.read', currentScope))) return

    if (input.departmentId !== undefined || input.teamId !== undefined) {
      const targetDepartmentId = input.departmentId !== undefined ? input.departmentId : (existing.data.department_id as string | null)
      const targetTeamId = input.teamId !== undefined ? input.teamId : (existing.data.team_id as string | null)
      const resolved = await resolveDirectoryScope(supabaseClients.forService(), existing.data.organization_id as string, targetDepartmentId, targetTeamId)
      if (resolved === null) return reply.code(400).send({ error: 'invalid_request', correlationId: request.id })
      if (!(await requirePermission(request, reply, 'directory.read', resolved))) return
    }
    // Abgelaufene Aufgaben zaehlen mit: Das Konto steht weiter in der Mitgliederliste, und Verbinden gibt keinen Zugang.
    if (input.profileId && !(await isAnyMemberOfOrganization(client, input.profileId, existing.data.organization_id as string, { includesExpired: true }))) {
      return reply.code(400).send({ error: 'profile_not_a_member', correlationId: request.id })
    }
    // Von Hand verbindet man ein Konto mit genau einer Person: Ein falsch verbundenes entscheidet mit, ob
    // Beitraege als von Minderjaehrigen verfasst gelten. Geschwister teilen ein Konto ueber Einladungen oder POST /v1/people/:id/account.
    if (input.profileId && input.profileId !== existing.data.profile_id) {
      if (existing.data.profile_id) return reply.code(409).send({ error: 'person_has_account', correlationId: request.id })
      // Mit der Service Role: Die andere Person kann in einer Gruppe stehen, die der Anfragende nicht sieht.
      const taken = await supabaseClients.forService().from('directory_people').select('id').eq('organization_id', existing.data.organization_id as string).eq('profile_id', input.profileId).limit(1)
      if (taken.error) throw taken.error
      if (taken.data.length > 0) return reply.code(409).send({ error: 'account_has_person', correlationId: request.id })
    }

    const referenceYear = new Date().getFullYear()
    const update: Record<string, unknown> = {}
    if (input.firstName !== undefined) update.first_name = input.firstName
    if (input.lastName !== undefined) update.last_name = input.lastName
    if (input.departmentId !== undefined) update.department_id = input.departmentId
    if (input.teamId !== undefined) update.team_id = input.teamId
    if (input.birthYear !== undefined) update.birth_year = input.birthYear
    if (input.status !== undefined) update.status = input.status
    if (input.leftAt !== undefined) update.left_at = input.leftAt
    if (input.joinedAt !== undefined) update.joined_at = input.joinedAt
    if (input.email !== undefined) update.email = input.email
    if (input.profileId !== undefined) update.profile_id = input.profileId
    // Massgeblich ist das Geburtsjahr nach dieser Aenderung, nicht die Angabe des Aufrufers --
    // siehe resolveIsMinor. Bleibt das Geburtsjahr unberuehrt, zaehlt das gespeicherte.
    const effectiveBirthYear = input.birthYear !== undefined ? input.birthYear : (existing.data.birth_year as number | null)
    if (input.isMinor !== undefined || input.birthYear !== undefined) {
      // Ohne Geburtsjahr sagt eine Aenderung nichts ueber das Alter: dann bleibt die gespeicherte Angabe.
      const requested = input.isMinor ?? (effectiveBirthYear === null ? (existing.data.is_minor as boolean) : undefined)
      update.is_minor = resolveIsMinor(requested, effectiveBirthYear, referenceYear)
    }

    // createPeopleMatchStrategy.localUpdatedAtOf (packages/member-directory) vergleicht
    // source_updated_at, nicht updated_at -- sonst wuerde ein frischer Sync-Lauf (der
    // updated_at ueber den generischen Trigger ebenfalls anhebt) faelschlich als "lokal neuer"
    // gelten, obwohl nur die Quelle selbst geschrieben hat. Eine manuelle Aenderung an einem der
    // von planSync verglichenen Felder muss deshalb selbst source_updated_at auf jetzt setzen,
    // sonst gewinnt beim naechsten Sync-Lauf stillschweigend wieder die (aeltere) Quelle gegen die
    // gerade erst korrigierten Daten (beim adversarialen Review gefunden).
    const touchesSyncedField = ['first_name', 'last_name', 'birth_year', 'email', 'department_id', 'team_id', 'status'].some((field) => field in update)
    if (touchesSyncedField) update.source_updated_at = new Date().toISOString()

    const result = await supabaseClients
      .forService()
      .from('directory_people')
      .update(update)
      .eq('id', params.id)
      .select(DIRECTORY_PERSON_COLUMNS)
      .maybeSingle()
    if (result.error) throw result.error
    if (!result.data) return reply.code(404).send({ error: 'not_found', correlationId: request.id })
    await recordAuditEvent(request, {
      organizationId: existing.data.organization_id as string, action: 'directory_person.updated', entityType: 'directory_people', entityId: params.id, metadata: { fields: Object.keys(update) },
    })
    return reply.code(200).send(mapDirectoryPersonRow(result.data))
  })

  // --- Paket 014: eigenes Profil (Selbstbedienung, keine Vereinsdaten) -----------------------

  app.get('/v1/me/profile', async (request, reply) => {
    if (!(await requireAuth(request, reply))) return
    const client = supabaseClients.forUser(request.auth!.accessToken)
    const profile = await client.from('profiles').select('id, display_name, avatar_path').eq('id', request.auth!.userId).single()
    if (profile.error) throw profile.error
    return reply.code(200).send(ProfileSchema.parse({ id: profile.data.id, displayName: profile.data.display_name, avatarPath: profile.data.avatar_path }))
  })

  app.patch('/v1/me/profile', async (request, reply) => {
    if (!(await requireAuth(request, reply))) return
    const input = UpdateProfileRequestSchema.parse(request.body)
    const client = supabaseClients.forUser(request.auth!.accessToken)
    const update: Record<string, unknown> = {}
    if (input.displayName !== undefined) update.display_name = input.displayName
    const result = await client.from('profiles').update(update).eq('id', request.auth!.userId).select('id, display_name, avatar_path').single()
    if (result.error) throw result.error
    return reply.code(200).send(ProfileSchema.parse({ id: result.data.id, displayName: result.data.display_name, avatarPath: result.data.avatar_path }))
  })
}
