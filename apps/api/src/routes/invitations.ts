import { AcceptInvitationRequestSchema, AcceptInvitationResponseSchema, CreateInvitationRequestSchema, InvitationSchema, UuidSchema } from '@vereinsfunk/contracts'
import { canAssignRole } from '@vereinsfunk/authorization'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { INVITATION_COLUMNS, mapInvitationRow } from '../apiMappers.js'
import { generateInvitationToken, invitationCallbackUrls, sendInvitationThroughSupabaseAuth } from '../invitations.js'
import { createInvitation, InvitationCreationError } from '../services/invitations.js'
import type { ApiRouteContext } from './context.js'
import { createAuditRecorder } from './shared.js'
import { resolveInvitationScope, toPermissionScope } from '../services/scopeAuthorization.js'
import type { PermissionScope } from '../auth.js'

/** Erstellt den Auth-Callback zur Vereinseinladung mit dem URL-kodierten Einladungstoken. */
function invitationUrls(webBaseUrl: string, rawToken: string): { accept: string } {
  return invitationCallbackUrls(webBaseUrl, `/einladung?token=${encodeURIComponent(rawToken)}`)
}

export function registerInvitationRoutes(app: FastifyInstance, context: ApiRouteContext): void {
  const { requireAuth, requirePermissionAnyOf, supabaseClients, roleProvider, environment } = context
  const recordAuditEvent = createAuditRecorder(supabaseClients)

  /**
   * Einladungen verwaltet member.invite; in der eigenen Mannschaft reicht fuer Spieler player.invite
   * (specs/008). Ohne role (Liste) zaehlt jede Mannschaft, die Zeilen filtert dann die RLS.
   */
  const mayManageInvitations = (request: FastifyRequest, reply: FastifyReply, scope: PermissionScope, role?: string) =>
    requirePermissionAnyOf(request, reply, scope.teamId && (role === undefined || role === 'player') ? ['member.invite', 'player.invite'] : ['member.invite'], scope)

  /**
   * Laedt eine offene Einladung und prueft das Recht in ihrem Scope. Sendet 404 bzw. die
   * Ablehnung und liefert dann null.
   */
  async function loadOpenInvitation(request: FastifyRequest, reply: FastifyReply, client: SupabaseClient, invitationId: string) {
    const existing = await client
      .from('invitations')
      .select('organization_id, department_id, team_id, email, role, send_count, accepted_at, revoked_at')
      .eq('id', invitationId)
      .maybeSingle()
    if (existing.error) throw existing.error
    // Nur eine offene Einladung ist erneut versendbar oder widerrufbar. Ein Widerruf auf einer
    // bereits angenommenen Zeile aenderte nichts an der entstandenen Mitgliedschaft, setzte aber
    // revoked_at und schrieb einen irrefuehrenden Audit-Eintrag; ein zweiter Widerruf erzeugte nur
    // Rauschen (im Nachfolge-Review dieses PRs gefunden).
    if (!existing.data || existing.data.accepted_at || existing.data.revoked_at) {
      reply.code(404).send({ error: 'not_found', correlationId: request.id })
      return null
    }
    const scope = toPermissionScope(
      existing.data.organization_id as string,
      existing.data.department_id as string | null,
      existing.data.team_id as string | null,
    )
    if (!(await mayManageInvitations(request, reply, scope, existing.data.role as string))) return null
    return { scope, email: existing.data.email as string, sendCount: existing.data.send_count as number }
  }

  app.get('/v1/organizations/:id/invitations', async (request, reply) => {
    if (!(await requireAuth(request, reply))) return
    const params = z.object({ id: UuidSchema }).parse(request.params)
    // Optionale Scope-Parameter: die RLS-Policy invitations_select_admin erlaubt einem
    // department_admin/team_manager bereits, offene Einladungen der eigenen Abteilung/des
    // eigenen Teams zu sehen -- ohne diese Parameter verlangte diese Route immer
    // organisationsweites member.invite, sodass ein Abteilungsverantwortlicher seine eigenen
    // offenen Einladungen nie auflisten konnte (beim Review dieses Pakets gefunden). Ohne
    // Parameter bleibt das Verhalten unveraendert organisationsweit.
    const query = z.object({ departmentId: UuidSchema.optional(), teamId: UuidSchema.optional() }).parse(request.query)
    const client = supabaseClients.forUser(request.auth!.accessToken)
    // Dieselbe serverseitige Verifikation der Scope-Kette wie in POST /v1/invitations: ohne sie
    // pruefte requirePermission auf einer frei vom Client zusammengesetzten Kette (fremde
    // organizationId plus eigene departmentId) und liess den Aufruf durch. Ein Leck entstand
    // dadurch nur nicht, weil der zusammengesetzte Fremdschluessel auf invitations eine solche
    // Kombination ohnehin auf null Zeilen filtert -- die Sicherheit haengt damit an einem
    // Fremdschluessel statt an einer Pruefung (im Nachfolge-Review dieses PRs gefunden).
    const resolved = await resolveInvitationScope(supabaseClients.forService(), {
      organizationId: params.id,
      departmentId: query.departmentId ?? null,
      teamId: query.teamId ?? null,
    })
    if (!resolved) return reply.code(404).send({ error: 'not_found', correlationId: request.id })
    if (!(await mayManageInvitations(request, reply, resolved.scope))) return
    let invitationsQuery = client
      .from('invitations')
      .select(INVITATION_COLUMNS)
      .eq('organization_id', params.id)
      .is('accepted_at', null)
      .is('revoked_at', null)
    if (query.teamId) invitationsQuery = invitationsQuery.eq('team_id', query.teamId)
    else if (query.departmentId) invitationsQuery = invitationsQuery.eq('department_id', query.departmentId)
    const result = await invitationsQuery.order('created_at', { ascending: false })
    if (result.error) throw result.error
    return reply.code(200).send(result.data.map((row) => InvitationSchema.parse(mapInvitationRow(row))))
  })

  app.post('/v1/invitations', async (request, reply) => {
    if (!(await requireAuth(request, reply))) return
    const input = CreateInvitationRequestSchema.parse(request.body)
    const client = supabaseClients.forUser(request.auth!.accessToken)
    const resolved = await resolveInvitationScope(supabaseClients.forService(), input)
    if (!resolved) return reply.code(404).send({ error: 'not_found', correlationId: request.id })
    const { scope } = resolved
    if (!(await mayManageInvitations(request, reply, scope, input.role))) return
    const roles = await roleProvider.rolesForScope(request.auth!, scope)
    if (!canAssignRole(roles, input.role)) return reply.code(403).send({ error: 'forbidden', correlationId: request.id })
    try {
      const created = await createInvitation(client, supabaseClients.forService(), input, environment.WEB_BASE_URL ?? 'http://localhost:4200')
      if (!created.emailDelivered) request.log.error({ err: created.emailError, correlationId: request.id }, 'Supabase invitation email delivery failed')
      await recordAuditEvent(request, {
        organizationId: scope.organizationId,
        action: 'invitation.created',
        entityType: 'invitations',
        entityId: created.invitation.id,
        metadata: { email: input.email, role: input.role, departmentId: scope.departmentId ?? null, teamId: scope.teamId ?? null, directoryPersonId: input.directoryPersonId ?? null, emailDelivered: created.emailDelivered },
      })
      return reply.code(201).send({ ...created.invitation, emailDelivered: created.emailDelivered })
    } catch (error) {
      if (error instanceof InvitationCreationError) {
        return reply.code(error.status).send({ error: error.code, correlationId: request.id })
      }
      throw error
    }
  })

  app.post('/v1/invitations/:id/resend', async (request, reply) => {
    if (!(await requireAuth(request, reply))) return
    const params = z.object({ id: UuidSchema }).parse(request.params)
    const client = supabaseClients.forUser(request.auth!.accessToken)
    const invitation = await loadOpenInvitation(request, reply, client, params.id)
    if (!invitation) return
    const { scope } = invitation
    if (invitation.sendCount >= 10) return reply.code(429).send({ error: 'resend_limit_reached', correlationId: request.id })
    const { rawToken, tokenHash } = generateInvitationToken()
    // resend_invitation() ist eine security-definer-RPC: sie prueft und erhoeht dasselbe
    // adressbezogene Rate-Limit wie create_invitation() atomar mit dem Update selbst (siehe dort).
    const rpc = await client.rpc('resend_invitation', { target_invitation_id: params.id, target_token_hash: tokenHash })
    if (rpc.error) {
      if (rpc.error.message.includes('resend_limit_reached')) return reply.code(429).send({ error: 'resend_limit_reached', correlationId: request.id })
      if (rpc.error.message.includes('resent at most once per hour')) return reply.code(429).send({ error: 'resend_rate_limited', correlationId: request.id })
      if (rpc.error.message.includes('directory_person_left')) return reply.code(409).send({ error: 'person_left', correlationId: request.id })
      if (rpc.error.message.includes('not_found')) return reply.code(404).send({ error: 'not_found', correlationId: request.id })
      throw rpc.error
    }
    const updateData = rpc.data as Record<string, unknown>
    const urls = invitationUrls(environment.WEB_BASE_URL ?? 'http://localhost:4200', rawToken)
    let emailDelivered = true
    try {
      await sendInvitationThroughSupabaseAuth(supabaseClients.forService(), invitation.email, urls)
    } catch (error) {
      emailDelivered = false
      request.log.error({ err: error, correlationId: request.id }, 'Supabase invitation email delivery failed')
    }
    await recordAuditEvent(request, {
      organizationId: scope.organizationId,
      action: 'invitation.resent',
      entityType: 'invitations',
      entityId: params.id,
      metadata: { email: invitation.email, emailDelivered },
    })
    return reply.code(200).send({ ...InvitationSchema.parse(mapInvitationRow(updateData)), emailDelivered })
  })

  app.post('/v1/invitations/:id/revoke', async (request, reply) => {
    if (!(await requireAuth(request, reply))) return
    const params = z.object({ id: UuidSchema }).parse(request.params)
    const client = supabaseClients.forUser(request.auth!.accessToken)
    const invitation = await loadOpenInvitation(request, reply, client, params.id)
    if (!invitation) return
    const { scope } = invitation
    const update = await client
      .from('invitations')
      .update({ revoked_at: new Date().toISOString() })
      .eq('id', params.id)
      // Zwischen dem Lesen oben und diesem Schreiben kann die Einladung angenommen worden sein.
      .is('accepted_at', null)
      .is('revoked_at', null)
      .select(INVITATION_COLUMNS)
      .maybeSingle()
    if (update.error) throw update.error
    if (!update.data) return reply.code(404).send({ error: 'not_found', correlationId: request.id })
    await recordAuditEvent(request, {
      organizationId: scope.organizationId,
      action: 'invitation.revoked',
      entityType: 'invitations',
      entityId: params.id,
      metadata: { email: invitation.email },
    })
    return reply.code(200).send(InvitationSchema.parse(mapInvitationRow(update.data)))
  })

  app.post('/v1/invitations/accept', async (request, reply) => {
    if (!(await requireAuth(request, reply))) return
    const input = AcceptInvitationRequestSchema.parse(request.body)
    const client = supabaseClients.forUser(request.auth!.accessToken)
    const rpc = await client.rpc('accept_invitation', { raw_token: input.token })
    if (rpc.error) {
      // Wer ausgetreten ist, dessen Einladung gilt nicht mehr.
      if (rpc.error.message.includes('invitation_not_found_or_expired') || rpc.error.message.includes('directory_person_left')) return reply.code(410).send({ error: 'invitation_not_found_or_expired', correlationId: request.id })
      if (rpc.error.message.includes('invitation_email_mismatch')) return reply.code(403).send({ error: 'invitation_email_mismatch', correlationId: request.id })
      if (rpc.error.message.includes('platform_admin_cannot_hold_membership')) return reply.code(409).send({ error: 'platform_admin_cannot_hold_membership', correlationId: request.id })
      throw rpc.error
    }
    const data = rpc.data as { organizationId: string; departmentId: string | null; teamId: string | null; role: string }
    return reply.code(200).send(AcceptInvitationResponseSchema.parse(data))
  })
}
