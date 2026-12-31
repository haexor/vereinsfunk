import { CreateInvitationRequestSchema, InvitationSchema, type CreateInvitationRequest, type Invitation } from '@vereinsfunk/contracts'
import type { SupabaseClient } from '@supabase/supabase-js'
import { mapInvitationRow } from '../apiMappers.js'
import { generateInvitationToken, invitationCallbackUrls, sendInvitationThroughSupabaseAuth } from '../invitations.js'

type InvitationCreationErrorCode = 'already_a_member' | 'invitation_already_open' | 'resend_limit_reached' | 'resend_rate_limited' | 'invite_not_allowed' | 'person_left' | 'invalid_request'

// HTTP-Status je Fehlercode an einer Stelle, damit jede Route, die createInvitation aufruft
// (Einladungen, PlayerBoard-Kader, Agent-Vorschlaege), dieselbe Antwort gibt.
const INVITATION_CREATION_ERROR_STATUS: Readonly<Record<InvitationCreationErrorCode, number>> = {
  already_a_member: 409,
  invitation_already_open: 409,
  resend_limit_reached: 429,
  resend_rate_limited: 429,
  invite_not_allowed: 403,
  person_left: 409,
  invalid_request: 400,
}

export class InvitationCreationError extends Error {
  readonly status: number

  constructor(readonly code: InvitationCreationErrorCode) {
    super(code)
    this.status = INVITATION_CREATION_ERROR_STATUS[code]
  }
}

/** Wirft fuer bekannte RPC- und Integritaetsfehler einen fachlichen Einladungsfehler, sonst den Originalfehler. */
function mapCreateInvitationError(error: { code?: string | null; message?: string | null }): never {
  const message = error.message ?? ''
  if (message.includes('invitation_already_open')) throw new InvitationCreationError('invitation_already_open')
  if (message.includes('resend_limit_reached')) throw new InvitationCreationError('resend_limit_reached')
  if (message.includes('resent at most once per hour')) throw new InvitationCreationError('resend_rate_limited')
  if (message.includes('insufficient_permission')) throw new InvitationCreationError('invite_not_allowed')
  if (message.includes('directory_person_left')) throw new InvitationCreationError('person_left')
  if (message.includes('directory_person_not_in_team')) throw new InvitationCreationError('invalid_request')
  if (error.code === '23514' || error.code === '23503') throw new InvitationCreationError('invalid_request')
  throw error
}

/**
 * Write-Use-Case der Einladungsroute (bestätigte Agent-Proposals laufen über dieselbe Route). Die
 * aufrufende Route bindet den Scope vorher serverseitig und prüft die Rolle des Akteurs.
 */
export async function createInvitation(
  client: SupabaseClient,
  service: SupabaseClient,
  input: CreateInvitationRequest,
  webBaseUrl: string,
): Promise<{ invitation: Invitation; emailDelivered: boolean; emailError?: unknown }> {
  const invitation = CreateInvitationRequestSchema.parse(input)
  const alreadyMember = await client.rpc('email_has_membership', {
    target_organization_id: invitation.organizationId,
    target_department_id: invitation.departmentId ?? null,
    target_team_id: invitation.teamId ?? null,
    target_email: invitation.email,
  })
  if (alreadyMember.error) throw alreadyMember.error
  if (alreadyMember.data) throw new InvitationCreationError('already_a_member')

  const { rawToken, tokenHash } = generateInvitationToken()
  const created = await client.rpc('create_invitation', {
    target_organization_id: invitation.organizationId,
    target_department_id: invitation.departmentId ?? null,
    target_team_id: invitation.teamId ?? null,
    target_email: invitation.email,
    target_role: invitation.role,
    target_token_hash: tokenHash,
    // Die RPC prueft, ob der Einladende diese Person einladen darf.
    target_directory_person_id: invitation.directoryPersonId ?? null,
  })
  if (created.error) mapCreateInvitationError(created.error)

  let emailDelivered = true
  let emailError: unknown
  try {
    const acceptPath = `/einladung?token=${encodeURIComponent(rawToken)}`
    await sendInvitationThroughSupabaseAuth(service, invitation.email, invitationCallbackUrls(webBaseUrl, acceptPath))
  } catch (error) {
    emailDelivered = false
    emailError = error
  }
  return {
    invitation: InvitationSchema.parse(mapInvitationRow(created.data as Record<string, unknown>)),
    emailDelivered,
    emailError,
  }
}
