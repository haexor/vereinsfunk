import { isInTeam } from '../../services/personGroups.js'
import { hasPermission } from '@vereinsfunk/authorization'
import {
  CreatePlayerboardPlayerRequestSchema,
  InvitePlayerboardPlayerRequestSchema,
  PlayerboardPlayerSchema,
  UpdatePlayerboardPlayerRequestSchema,
  UuidSchema,
} from '@vereinsfunk/contracts'
import { deriveIsMinor } from '@vereinsfunk/member-directory'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { createInvitation, InvitationCreationError } from '../../services/invitations.js'
import { parseSupabaseData } from '../../supabase.js'
import type { ApiRouteContext } from '../context.js'
import { createAuditRecorder } from '../shared.js'
import { requireStatsAccess, sendDatabaseError } from './shared.js'
import { loadTeamScope } from '../shared.js'

type RosterRow = {
  player_id: string; directory_person_id: string; first_name: string; last_name: string
  jersey_number: number | null; position: string | null; active: boolean; has_account: boolean
}

/** Laedt den ueber den uebergebenen Client sichtbaren Mannschaftskader; RPC-Fehler werden weitergeworfen. */
async function loadRoster(client: SupabaseClient, teamId: string): Promise<RosterRow[]> {
  const roster = await client.rpc('playerboard_team_roster', { target_team_id: teamId })
  if (roster.error) throw roster.error
  return (roster.data ?? []) as RosterRow[]
}

type PersonRow = { id: string; email: string | null; profile_id: string | null; birth_year: number | null; assignments?: { team_id: string | null }[] }

/** Laedt E-Mail und verknuepftes Konto der Verzeichnispersonen eines Kaders per Service-Client. */
async function loadPeople(service: SupabaseClient, rows: readonly RosterRow[]): Promise<Map<string, PersonRow>> {
  if (rows.length === 0) return new Map()
  const people = await service.from('directory_people').select('id, email, profile_id, birth_year, assignments:directory_person_assignments(team_id)').in('id', rows.map((row) => row.directory_person_id))
  if (people.error) throw people.error
  return new Map((people.data as PersonRow[]).map((person) => [person.id, person]))
}

/**
 * Validiert einen Kader-Eintrag als API-Antwort. isSelf markiert den Eintrag der aufrufenden Person;
 * E-Mail und Geburtsjahr (Trainerdaten) werden nur bei expliziter Uebergabe aufgenommen.
 */
function mapRosterRow(teamId: string, row: RosterRow, isSelf: boolean, trainerData?: { email: string | null; birthYear: number | null }) {
  return PlayerboardPlayerSchema.parse({
    id: row.player_id, teamId, directoryPersonId: row.directory_person_id, firstName: row.first_name, lastName: row.last_name,
    jerseyNumber: row.jersey_number, position: row.position, active: row.active, hasAccount: row.has_account, isSelf,
    ...(trainerData ?? {}),
  })
}

// Wer nicht mehr zur Mannschaft gehoert, steht nur noch mit Namen im Kader.
function trainerDataOf(teamId: string, person: PersonRow | undefined) {
  if (!person?.assignments?.some((assignment) => assignment.team_id === teamId)) return { email: null, birthYear: null }
  return { email: person?.email ?? null, birthYear: person?.birth_year ?? null }
}

/** Registriert Kaderabfrage, Spielerpflege und Einladungen mit Scope- und Berechtigungspruefung. */
export function registerPlayerboardPlayerRoutes(app: FastifyInstance, context: ApiRouteContext): void {
  const { requireAuth, requirePermission, requirePermissionAnyOf, supabaseClients, roleProvider, environment } = context
  const recordAuditEvent = createAuditRecorder(supabaseClients)

  /**
   * Einzelner Kader-Eintrag fuer Schreibrouten: Mannschaft ueber den Service-Client (siehe
   * loadTeamScope), Recht danach per requirePermission.
   */
  async function loadPlayer(request: FastifyRequest, reply: FastifyReply, playerId: string) {
    const player = await supabaseClients.forService().from('playerboard_players')
      .select('id, organization_id, department_id, team_id, directory_person_id').eq('id', playerId).maybeSingle()
    if (player.error) throw player.error
    if (!player.data) {
      reply.code(404).send({ error: 'not_found', correlationId: request.id })
      return null
    }
    return {
      id: player.data.id as string,
      directoryPersonId: player.data.directory_person_id as string,
      scope: { organizationId: player.data.organization_id as string, departmentId: player.data.department_id as string, teamId: player.data.team_id as string },
    }
  }

  /**
   * Laedt einen Kader-Eintrag nach autorisiertem Schreiben erneut und ergaenzt die Verzeichnis-E-Mail.
   * Wirft einen Fehler, wenn der Spieler fuer den Nutzer nicht sichtbar ist.
   */
  async function playerResponse(request: FastifyRequest, teamId: string, playerId: string) {
    const client = supabaseClients.forUser(request.auth!.accessToken)
    const row = (await loadRoster(client, teamId)).find((candidate) => candidate.player_id === playerId)
    if (!row) throw new Error('player not visible after write')
    const person = (await loadPeople(supabaseClients.forService(), [row])).get(row.directory_person_id)
    return mapRosterRow(teamId, row, person?.profile_id === request.auth!.userId, trainerDataOf(teamId, person))
  }

  app.get('/v1/playerboard/teams/:teamId/players', async (request, reply) => {
    if (!(await requireAuth(request, reply))) return
    const params = z.object({ teamId: UuidSchema }).parse(request.params)
    const scope = await loadTeamScope(supabaseClients.forService(), params.teamId)
    if (!scope) return reply.code(404).send({ error: 'not_found', correlationId: request.id })
    if (!(await requireStatsAccess(context, request, reply, scope))) return
    const rows = await loadRoster(supabaseClients.forUser(request.auth!.accessToken), params.teamId)
    // E-Mail-Adressen nur fuer Trainer: Spieler und Mitlesende sehen Namen und Rueckennummern.
    const canManage = hasPermission(await roleProvider.rolesForScope(request.auth!, scope), 'training.manage')
    const people = await loadPeople(supabaseClients.forService(), rows)
    return reply.code(200).send(rows.map((row) => {
      const person = people.get(row.directory_person_id)
      const isSelf = person?.profile_id === request.auth!.userId
      return canManage ? mapRosterRow(params.teamId, row, isSelf, trainerDataOf(params.teamId, person)) : mapRosterRow(params.teamId, row, isSelf)
    }))
  })

  app.post('/v1/playerboard/players', async (request, reply) => {
    if (!(await requireAuth(request, reply))) return
    const input = CreatePlayerboardPlayerRequestSchema.parse(request.body)
    const scope = await loadTeamScope(supabaseClients.forService(), input.teamId)
    if (!scope) return reply.code(404).send({ error: 'not_found', correlationId: request.id })
    if (!(await requirePermission(request, reply, 'training.manage', scope))) return

    let playerId: string
    if ('directoryPersonId' in input) {
      // Vorhandene Person: mit dem Nutzer-Client, damit die Insert-Policy greift -- sie verlangt,
      // dass der Trainer die Person ueber seine eigene RLS lesen darf (directory.read in ihrem Scope).
      const insert = await supabaseClients.forUser(request.auth!.accessToken).from('playerboard_players').insert({
        organization_id: scope.organizationId, department_id: scope.departmentId, team_id: scope.teamId,
        directory_person_id: input.directoryPersonId, jersey_number: input.jerseyNumber ?? null, position: input.position ?? null,
        created_by: request.auth!.userId,
      }).select('id').single()
      if (insert.error) {
        if (insert.error.code === '23505') return reply.code(409).send({ error: 'player_already_in_team', correlationId: request.id })
        if (insert.error.code === '23503') return reply.code(404).send({ error: 'not_found', correlationId: request.id })
        if (sendDatabaseError(request, reply, insert.error)) return
        throw insert.error
      }
      playerId = insert.data.id as string
    } else {
      // Neue Person: Verzeichnisperson und Kader-Eintrag in einer Transaktion. is_minor leitet der
      // Server aus dem Geburtsjahr her (wie POST .../directory-people).
      const birthYear = input.birthYear ?? null
      const created = await supabaseClients.forService().rpc('playerboard_create_player', {
        target_team_id: scope.teamId, target_first_name: input.firstName, target_last_name: input.lastName,
        target_birth_year: birthYear, target_is_minor: birthYear !== null ? deriveIsMinor(birthYear, new Date().getFullYear()) : false,
        target_email: input.email ?? null, target_jersey_number: input.jerseyNumber ?? null, target_position: input.position ?? null,
        target_created_by: request.auth!.userId,
      })
      if (created.error) {
        if (sendDatabaseError(request, reply, created.error)) return
        throw created.error
      }
      playerId = (created.data as { id: string }).id
    }
    await recordAuditEvent(request, {
      organizationId: scope.organizationId, action: 'playerboard_player.created', entityType: 'playerboard_players', entityId: playerId,
      metadata: { teamId: scope.teamId, existingPerson: 'directoryPersonId' in input },
    })
    return reply.code(201).send(await playerResponse(request, scope.teamId, playerId))
  })

  app.patch('/v1/playerboard/players/:id', async (request, reply) => {
    if (!(await requireAuth(request, reply))) return
    const params = z.object({ id: UuidSchema }).parse(request.params)
    const input = UpdatePlayerboardPlayerRequestSchema.parse(request.body)
    const player = await loadPlayer(request, reply, params.id)
    if (!player) return
    if (!(await requirePermission(request, reply, 'training.manage', player.scope))) return
    const touchesPerson = [input.email, input.firstName, input.lastName, input.birthYear].some((value) => value !== undefined)
    if ((input.active || touchesPerson) && !(await isInTeam(supabaseClients.forService(), player.directoryPersonId, player.scope.teamId!))) {
      return reply.code(409).send({ error: 'person_not_in_team', correlationId: request.id })
    }

    // Ohne externe ID besteht die Importidentitaet aus Name und Geburtsjahr. Eine
    // Aenderung wuerde beim naechsten Import eine zweite Person erzeugen.
    if (input.firstName !== undefined || input.lastName !== undefined || input.birthYear !== undefined) {
      const existing = await supabaseClients.forService().from('directory_people')
        .select('first_name, last_name, birth_year, source_id, external_id')
        .eq('organization_id', player.scope.organizationId).eq('id', player.directoryPersonId).single()
      if (existing.error) throw existing.error
      const identityChanged = (input.firstName !== undefined && input.firstName !== existing.data.first_name)
        || (input.lastName !== undefined && input.lastName !== existing.data.last_name)
        || (input.birthYear !== undefined && input.birthYear !== existing.data.birth_year)
      if (identityChanged && existing.data.source_id && !existing.data.external_id) {
        return reply.code(409).send({ error: 'import_identity_required', correlationId: request.id })
      }
    }

    const update: Record<string, unknown> = {}
    if (input.jerseyNumber !== undefined) update.jersey_number = input.jerseyNumber
    if (input.position !== undefined) update.position = input.position
    if (input.active !== undefined) update.active = input.active
    if (Object.keys(update).length > 0) {
      const result = await supabaseClients.forUser(request.auth!.accessToken).from('playerboard_players').update(update).eq('id', params.id).select('id')
      if (result.error) {
        if (sendDatabaseError(request, reply, result.error)) return
        throw result.error
      }
      if (result.data.length === 0) return reply.code(403).send({ error: 'forbidden', correlationId: request.id })
    }
    // E-Mail, Namen und Geburtsjahr gehoeren der Verzeichnisperson (Paket 054). Der Trainer pflegt
    // seinen Kader und darf sie fuer Personen seines Kaders aendern -- auch ohne directory.read auf
    // deren Scope.
    const person: Record<string, unknown> = {}
    if (input.email !== undefined) person.email = input.email
    if (input.firstName !== undefined) person.first_name = input.firstName
    if (input.lastName !== undefined) person.last_name = input.lastName
    if (input.birthYear !== undefined) {
      person.birth_year = input.birthYear
      // Wie in PATCH /v1/directory-people: is_minor leitet der Server aus dem Geburtsjahr her. Wird
      // das Jahr entfernt, bleibt die bisherige Einstufung -- das Loeschen darf den Schutz nicht senken.
      if (input.birthYear !== null) person.is_minor = deriveIsMinor(input.birthYear, new Date().getFullYear())
    }
    if (Object.keys(person).length > 0) {
      // source_updated_at, damit ein spaeterer Sync-Lauf die Korrektur nicht mit aelteren Quelldaten
      // ueberschreibt (siehe PATCH /v1/directory-people/:id).
      const saved = await supabaseClients.forService().from('directory_people')
        .update({ ...person, source_updated_at: new Date().toISOString() }).eq('id', player.directoryPersonId)
      if (saved.error) throw saved.error
    }
    await recordAuditEvent(request, {
      organizationId: player.scope.organizationId, action: 'playerboard_player.updated', entityType: 'playerboard_players', entityId: params.id,
      metadata: { fields: [...Object.keys(update), ...Object.keys(person).filter((field) => field !== 'is_minor')] },
    })
    return reply.code(200).send(await playerResponse(request, player.scope.teamId, params.id))
  })

  // Kader-Eintrag und zugehoerige Punktestaende werden atomar geloescht. Die Sperre in
  // playerboard_delete_player serialisiert das mit parallelen Punkte-INSERTs.
  app.delete('/v1/playerboard/players/:id', async (request, reply) => {
    if (!(await requireAuth(request, reply))) return
    const params = z.object({ id: UuidSchema }).parse(request.params)
    const player = await loadPlayer(request, reply, params.id)
    if (!player) return
    if (!(await requirePermission(request, reply, 'training.manage', player.scope))) return
    // Die API prueft training.manage fuer den Scope, bevor der Service-RPC Kader und Punktestaende
    // in einer Transaktion entfernt.
    const result = await supabaseClients.forService().rpc('playerboard_delete_player', { target_player_id: params.id })
    if (result.error) throw result.error
    const outcome = parseSupabaseData(z.enum(['deleted', 'not_found']), result.data)
    // Der Eintrag wurde nach dem Laden fuer die Berechtigungspruefung parallel entfernt.
    if (outcome === 'not_found') return reply.code(404).send({ error: 'not_found', correlationId: request.id })
    await recordAuditEvent(request, {
      organizationId: player.scope.organizationId, action: 'playerboard_player.removed', entityType: 'playerboard_players', entityId: params.id,
      metadata: { teamId: player.scope.teamId },
    })
    return reply.code(204).send()
  })

  // Einladung aus dem Kader: Adresse aus dem Verzeichnis. Eine hier angegebene Adresse wird an der
  // Person gespeichert und gilt dann (der Trainer pflegt die Angaben seines Kaders).
  app.post('/v1/playerboard/players/:id/invite', async (request, reply) => {
    if (!(await requireAuth(request, reply))) return
    const params = z.object({ id: UuidSchema }).parse(request.params)
    const input = InvitePlayerboardPlayerRequestSchema.parse(request.body ?? {})
    const player = await loadPlayer(request, reply, params.id)
    if (!player) return
    if (!(await requirePermission(request, reply, 'training.manage', player.scope))) return
    if (!(await requirePermissionAnyOf(request, reply, ['member.invite', 'player.invite'], player.scope))) return

    const service = supabaseClients.forService()
    if (!(await isInTeam(service, player.directoryPersonId, player.scope.teamId!))) return reply.code(409).send({ error: 'person_not_in_team', correlationId: request.id })
    const person = await service.from('directory_people').select('email, profile_id').eq('id', player.directoryPersonId).single()
    if (person.error) throw person.error
    if (person.data.profile_id) return reply.code(409).send({ error: 'player_has_account', correlationId: request.id })
    const email = input.email ?? (person.data.email as string | null)
    if (!email) return reply.code(422).send({ error: 'email_required', correlationId: request.id })
    if (input.email && input.email !== person.data.email) {
      const saved = await service.from('directory_people').update({ email: input.email, source_updated_at: new Date().toISOString() }).eq('id', player.directoryPersonId)
      if (saved.error) throw saved.error
    }

    try {
      const created = await createInvitation(
        supabaseClients.forUser(request.auth!.accessToken), service,
        { ...player.scope, email, role: 'player', directoryPersonId: player.directoryPersonId },
        environment.WEB_BASE_URL ?? 'http://localhost:4200',
      )
      if (!created.emailDelivered) request.log.error({ err: created.emailError, correlationId: request.id }, 'Supabase invitation email delivery failed')
      await recordAuditEvent(request, {
        organizationId: player.scope.organizationId, action: 'invitation.created', entityType: 'invitations', entityId: created.invitation.id,
        metadata: { email, role: 'player', teamId: player.scope.teamId, directoryPersonId: player.directoryPersonId, emailDelivered: created.emailDelivered },
      })
      return reply.code(201).send({ ...created.invitation, emailDelivered: created.emailDelivered })
    } catch (error) {
      if (error instanceof InvitationCreationError) {
        return reply.code(error.status).send({ error: error.code, correlationId: request.id })
      }
      throw error
    }
  })
}
