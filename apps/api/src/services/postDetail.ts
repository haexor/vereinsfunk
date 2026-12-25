import { hasPermission } from '@vereinsfunk/authorization'
import { PostDetailSchema, type PostDetail, type PostHistoryEntry } from '@vereinsfunk/contracts'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { RoleProvider } from '../auth.js'
import { fetchAllRows, fetchAllRowsForIds } from '../supabase.js'
import { decidableStageIds } from './decidableStages.js'
import { computeMediaGateBlockersForPostVersion } from './mediaGate.js'
import { resolveScopedEffectiveConfig } from './policyRules.js'
import { toPermissionScope } from './scopeAuthorization.js'

interface VersionRow { id: string; title: string; caption: string; created_by_user_id: string | null; created_at: string }
interface RequestRow {
  id: string; post_version_id: string; invalidated_at: string | null; created_at: string
  self_approval_allowed: boolean; allow_same_reviewer_across_stages: boolean
}
interface StageRow { id: string; position: number; label: string; is_minor_stage: boolean; status: string; reviewer_snapshot: { userId: string }[]; deadline_at: string | null }
interface DecisionRow { id: string; approval_stage_id: string; decided_by: string; decision: 'approved' | 'changes_requested' | 'rejected'; reason: string | null; created_at: string }
interface RouteChangeRow { id: string; changed_by: string; reason: string; created_at: string }

const SIGNED_URL_SECONDS = 600
// Ab hier kann der Beitrag beim Anbieter stehen; accept_text_generation_candidate lehnt eine neue Fassung ab.
const POSSIBLY_PUBLISHED = ['uploading', 'processing', 'published', 'unknown', 'action_required']

/**
 * Bilder einer Fassung zum Ansehen. post_media und media_derivatives verlangen per RLS eine
 * Vereinsrolle, deshalb der Service-Client: Aufrufen darf das nur, wer die Fassung selbst lesen durfte.
 * Signiert werden nur fertige Ableitungen dieser Fassung, nie Originale.
 */
async function signedPostMedia(service: SupabaseClient, organizationId: string, postVersionId: string): Promise<PostDetail['media']> {
  const media = await service.from('post_media').select('id, alt_text, media_derivative_id')
    .eq('organization_id', organizationId).eq('post_version_id', postVersionId).order('position')
  if (media.error) throw media.error
  if (media.data.length === 0) return []
  const derivatives = await service.from('media_derivatives').select('id, object_path, mime_type, status')
    .eq('organization_id', organizationId).in('id', media.data.map((row) => row.media_derivative_id as string))
  if (derivatives.error) throw derivatives.error
  const paths = derivatives.data.filter((row) => row.status === 'ready').map((row) => row.object_path as string)
  const signed = paths.length > 0 ? await service.storage.from('rendered-media').createSignedUrls(paths, SIGNED_URL_SECONDS) : null
  if (signed?.error) throw signed.error
  const urlByPath = new Map((signed?.data ?? []).map((entry) => [entry.path, entry.signedUrl]))
  return media.data.map((row) => {
    const derivative = derivatives.data.find((item) => item.id === row.media_derivative_id)
    return {
      id: row.id as string, altText: row.alt_text as string, mimeType: (derivative?.mime_type as string | undefined) ?? null,
      isReady: derivative?.status === 'ready', signedUrl: urlByPath.get(derivative?.object_path as string) || null,
    }
  })
}

/**
 * Alles fuer die Seite eines Beitrags; null, wenn die Person ihn nicht sehen darf. Was sie sieht,
 * entscheidet RLS ueber den Nutzer-Client. Der Service-Client kommt erst danach dazu: fuer die Bilder
 * der sichtbaren Fassung, fuer die Gueltigkeit ihrer Freigabe und fuer die Pruefung der Stufe, die die
 * Person entscheiden soll.
 */
export async function loadPostDetail(
  clients: { client: SupabaseClient; service: SupabaseClient; roleProvider: RoleProvider },
  auth: { userId: string; accessToken: string },
  postId: string,
): Promise<PostDetail | null> {
  const { client, service, roleProvider } = clients
  const post = await client.from('posts').select('id, organization_id, department_id, team_id, status, current_version_id, scheduled_for').eq('id', postId).maybeSingle()
  if (post.error) throw post.error
  if (!post.data) return null
  const organizationId = post.data.organization_id as string
  const departmentId = post.data.department_id as string | null
  const teamId = post.data.team_id as string | null

  const [versions, requests] = await Promise.all([
    fetchAllRows<VersionRow>((from, to) => client.from('post_versions').select('id, title, caption, created_by_user_id, created_at').eq('post_id', postId).order('id').range(from, to)),
    fetchAllRows<RequestRow>((from, to) => client.from('approval_requests').select('id, post_version_id, invalidated_at, self_approval_allowed, allow_same_reviewer_across_stages, created_at').eq('post_id', postId).order('id').range(from, to)),
  ])
  const version = versions.find((row) => row.id === post.data!.current_version_id) ?? null
  const currentRequest = requests.filter((row) => row.post_version_id === version?.id).sort((a, b) => b.created_at.localeCompare(a.created_at))[0]
  const requestIds = requests.map((row) => row.id)
  const [decisions, routeChanges, stages, publications, workshopSession, latestRequest] = await Promise.all([
    fetchAllRowsForIds<DecisionRow>(requestIds, (batch, from, to) => client.from('approval_decisions').select('id, approval_stage_id, decided_by, decision, reason, created_at').in('approval_request_id', batch).order('id').range(from, to)),
    fetchAllRowsForIds<RouteChangeRow>(requestIds, (batch, from, to) => client.from('approval_route_changes').select('id, changed_by, reason, created_at').in('approval_request_id', batch).order('id').range(from, to)),
    fetchAllRowsForIds<StageRow>(currentRequest ? [currentRequest.id] : [], (batch, from, to) =>
      client.from('approval_stages').select('id, position, label, is_minor_stage, status, reviewer_snapshot, deadline_at').in('approval_request_id', batch).order('position').range(from, to)),
    fetchAllRowsForIds<{ id: string; platform: string; status: string; scheduled_for: string | null }>(version ? [version.id] : [], (batch, from, to) =>
      client.from('publications').select('id, platform, status, scheduled_for').in('post_version_id', batch).order('platform').order('id').range(from, to)),
    // Lesbar fuer die Person, die ihn schreibt, und fuer alle mit post.edit.
    client.from('composition_sessions').select('id').eq('post_id', postId).limit(1).maybeSingle(),
    // Freigaben darf nicht jede Person lesen, die den Beitrag sieht. Dass eine nicht mehr gilt, muss sie trotzdem erfahren.
    version
      ? service.from('approval_requests').select('invalidated_at').eq('organization_id', organizationId).eq('post_version_id', version.id)
          .order('created_at', { ascending: false }).order('id', { ascending: false }).limit(1).maybeSingle()
      : { data: null, error: null },
  ])
  if (workshopSession.error) throw workshopSession.error
  if (latestRequest.error) throw latestRequest.error

  // Nur die gerade offene Stufe: Wer in einer spaeteren prueft, erfaehrt der Autor erst, wenn sie offen ist.
  const openStage = currentRequest && !currentRequest.invalidated_at ? stages.find((row) => row.status === 'open' || row.status === 'stalled') : undefined
  const reviewerIds = openStage?.reviewer_snapshot.map((entry) => entry.userId) ?? []
  const decidable = openStage && currentRequest && version && reviewerIds.includes(auth.userId)
    ? await decidableStageIds(service, { organizationId, userId: auth.userId }, [{
        id: openStage.id, position: openStage.position, request: currentRequest, authorId: version.created_by_user_id,
        post: { department_id: departmentId, team_id: teamId },
      }])
    : new Set<string>()
  const canDecide = openStage !== undefined && decidable.has(openStage.id)

  // Wer noch entscheiden kann, nach denselben Regeln wie authz.can_decide_stage().
  const closedStageIds = stages
    .filter((row) => openStage && (row.id === openStage.id || (!currentRequest?.allow_same_reviewer_across_stages && row.position < openStage.position)))
    .map((row) => row.id)
  const waitingIds = reviewerIds.filter((id) =>
    (currentRequest?.self_approval_allowed || id !== version?.created_by_user_id)
    && !decisions.some((row) => closedStageIds.includes(row.approval_stage_id) && row.decided_by === id))
  const userIds = [...new Set([...versions.map((row) => row.created_by_user_id), ...decisions.map((row) => row.decided_by), ...routeChanges.map((row) => row.changed_by), ...waitingIds])]
    .filter((id): id is string => id !== null)
  const [profiles, media, blockers, roles] = await Promise.all([
    fetchAllRowsForIds<{ id: string; display_name: string }>(userIds, (batch, from, to) => client.from('profiles').select('id, display_name').in('id', batch).order('id').range(from, to)),
    version ? signedPostMedia(service, organizationId, version.id) : [],
    version && canDecide
      ? resolveScopedEffectiveConfig(service, organizationId, departmentId, teamId).then((config) =>
          computeMediaGateBlockersForPostVersion(service, version.id, departmentId, { consentExpiresOnLeave: config.policies.consentExpiresOnLeave }))
      : [],
    roleProvider.rolesForScope(auth, toPermissionScope(organizationId, departmentId, teamId)),
  ])
  const nameById = new Map(profiles.map((row) => [row.id, row.display_name]))
  const nameOf = (id: string | null) => (id ? (nameById.get(id) ?? null) : null)

  // Bei gleicher Uhrzeit bleibt diese Reihenfolge: das Spaetere im Ablauf zuerst.
  const history: PostHistoryEntry[] = [
    ...decisions.map((row) => ({ id: row.id, kind: row.decision, actorName: nameOf(row.decided_by), reason: row.reason, createdAt: row.created_at })),
    ...routeChanges.map((row) => ({ id: row.id, kind: 'route_changed' as const, actorName: nameOf(row.changed_by), reason: row.reason, createdAt: row.created_at })),
    // Wer eingereicht hat, steht nur im Audit-Protokoll.
    ...requests.map((row) => ({ id: row.id, kind: 'approval_requested' as const, actorName: null, reason: null, createdAt: row.created_at })),
    ...versions.map((row) => ({ id: row.id, kind: 'version_created' as const, actorName: nameOf(row.created_by_user_id), reason: null, createdAt: row.created_at })),
  ].sort((a, b) => b.createdAt.localeCompare(a.createdAt))

  const status = post.data.status as string
  const approvalInvalidated = Boolean(latestRequest.data?.invalidated_at)
  const approvalLapsed = approvalInvalidated && ['approved', 'scheduled'].includes(status) && !publications.some((row) => POSSIBLY_PUBLISHED.includes(row.status))

  return PostDetailSchema.parse({
    id: postId, organizationId, departmentId, teamId, status, scheduledFor: post.data.scheduled_for,
    version: version ? { id: version.id, title: version.title, caption: version.caption, authorName: nameOf(version.created_by_user_id) } : null,
    media,
    decision: openStage && canDecide
      ? {
          stageId: openStage.id, label: openStage.label, isMinorStage: openStage.is_minor_stage, blockers,
          isOverdue: openStage.deadline_at !== null && new Date(openStage.deadline_at).getTime() < Date.now(),
        }
      : null,
    waitingFor: waitingIds.map(nameOf).filter((name) => name !== null),
    approvalInvalidated,
    canEdit: (['draft_ready', 'changes_requested'].includes(status) || approvalLapsed) && workshopSession.data !== null && hasPermission(roles, 'post.create'),
    publications: publications.map((row) => ({ id: row.id, platform: row.platform, status: row.status, scheduledFor: row.scheduled_for })),
    history,
  })
}
