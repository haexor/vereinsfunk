import { hasPermission } from '@vereinsfunk/authorization'
import type { PostDetail, PostState, PostStatusValue } from '@vereinsfunk/contracts'
import { missedPublicationTime } from '@vereinsfunk/domain'
import type { SupabaseClient } from '@supabase/supabase-js'
import { permissionScopeKey, type RoleProvider } from '../auth.js'
import { fetchAllRowsForIds } from '../supabase.js'
import { decidableStageIds, type DecidableStageCandidate } from './decidableStages.js'
import { postGroup } from './postGroup.js'
import { resolveRolesForScopes, toPermissionScope } from './scopeAuthorization.js'

export interface PostClients { client: SupabaseClient; service: SupabaseClient; roleProvider: RoleProvider }
export interface PostRow {
  id: string; organization_id: string; department_id: string | null; team_id: string | null
  status: PostStatusValue; current_version_id: string | null; scheduled_for: string | null
}
export const POST_COLUMNS = 'id, organization_id, department_id, team_id, status, current_version_id, scheduled_for'

interface VersionRow { id: string; title: string; caption: string; created_by_type: string; created_by_user_id: string | null }
interface RequestRow {
  id: string; post_version_id: string; invalidated_at: string | null; created_at: string
  self_approval_allowed: boolean; allow_same_reviewer_across_stages: boolean
}
interface StageRow {
  id: string; approval_request_id: string; position: number; label: string; is_minor_stage: boolean; status: string
  reviewer_snapshot: { userId: string }[]; deadline_at: string | null
}
interface DecisionRow { id: string; approval_request_id: string; approval_stage_id: string; decided_by: string; decision: string; reason: string | null; created_at: string }
interface PublicationRow { id: string; post_version_id: string; platform: string; status: PostState['publications'][number]['status']; scheduled_for: string | null }

// Ab hier kann der Beitrag beim Anbieter stehen; accept_text_generation_candidate lehnt eine neue Fassung ab.
const POSSIBLY_PUBLISHED: readonly string[] = ['uploading', 'processing', 'published', 'unknown', 'action_required']

/** Neueste Zeile je Fassung. */
function latestByVersion<T extends { post_version_id: string; created_at: string }>(rows: readonly T[]): Map<string, T> {
  const latest = new Map<string, T>()
  for (const row of rows) {
    const known = latest.get(row.post_version_id)
    if (!known || row.created_at > known.created_at) latest.set(row.post_version_id, row)
  }
  return latest
}

/** Wer in der offenen Stufe noch entscheiden kann, nach denselben Regeln wie authz.can_decide_stage(). */
function waitingReviewers(open: StageRow, stages: readonly StageRow[], request: RequestRow, authorId: string | null, decisions: readonly DecisionRow[]): string[] {
  const closedStageIds = stages
    .filter((row) => row.id === open.id || (!request.allow_same_reviewer_across_stages && row.position < open.position))
    .map((row) => row.id)
  return open.reviewer_snapshot.map((entry) => entry.userId).filter((id) =>
    (request.self_approval_allowed || id !== authorId) && !decisions.some((row) => closedStageIds.includes(row.approval_stage_id) && row.decided_by === id))
}

/**
 * Stand von Beitraegen eines Vereins aus Sicht der Person, fuer Liste und Beitragsseite. Die Beitraege
 * muessen ueber den Nutzer-Client gelesen sein. Der Service-Client beantwortet danach nur, ob eine
 * Freigabe noch gilt und ob die Person ihre Stufe entscheiden kann.
 */
export async function loadPostStates(
  { client, service, roleProvider }: PostClients,
  auth: { userId: string; accessToken: string },
  organizationId: string,
  posts: readonly PostRow[],
): Promise<Map<string, PostState & { version: PostDetail['version'] }>> {
  if (posts.length === 0) return new Map()
  const versionIds = posts.flatMap((post) => post.current_version_id ?? [])
  const [versions, readableRequests, latestRequests, publications, workshopSessions, rolesByScope] = await Promise.all([
    fetchAllRowsForIds<VersionRow>(versionIds, (batch, from, to) => client.from('post_versions').select('id, title, caption, created_by_type, created_by_user_id').in('id', batch).order('id').range(from, to)),
    fetchAllRowsForIds<RequestRow>(versionIds, (batch, from, to) =>
      client.from('approval_requests').select('id, post_version_id, invalidated_at, self_approval_allowed, allow_same_reviewer_across_stages, created_at').in('post_version_id', batch).order('id').range(from, to)),
    // Freigaben darf nicht jede Person lesen, die den Beitrag sieht. Dass eine nicht mehr gilt, muss sie trotzdem erfahren.
    fetchAllRowsForIds<Pick<RequestRow, 'post_version_id' | 'invalidated_at' | 'created_at'>>(versionIds, (batch, from, to) =>
      service.from('approval_requests').select('post_version_id, invalidated_at, created_at').eq('organization_id', organizationId).in('post_version_id', batch).order('id').range(from, to)),
    fetchAllRowsForIds<PublicationRow>(versionIds, (batch, from, to) => client.from('publications').select('id, post_version_id, platform, status, scheduled_for').in('post_version_id', batch).order('platform').order('id').range(from, to)),
    // Lesbar fuer die Person, die den Beitrag schreibt, und fuer alle mit post.edit.
    fetchAllRowsForIds<{ post_id: string }>(posts.map((post) => post.id), (batch, from, to) => client.from('composition_sessions').select('post_id').in('post_id', batch).order('id').range(from, to)),
    resolveRolesForScopes(roleProvider, auth, [...new Map(posts.map((post) => {
      const scope = toPermissionScope(organizationId, post.department_id, post.team_id)
      return [permissionScopeKey(scope), scope]
    })).values()]),
  ])
  const requestByVersion = latestByVersion(readableRequests)
  const requestIds = [...requestByVersion.values()].map((row) => row.id)
  const [stages, decisions] = await Promise.all([
    fetchAllRowsForIds<StageRow>(requestIds, (batch, from, to) =>
      client.from('approval_stages').select('id, approval_request_id, position, label, is_minor_stage, status, reviewer_snapshot, deadline_at').in('approval_request_id', batch).order('position').order('id').range(from, to)),
    fetchAllRowsForIds<DecisionRow>(requestIds, (batch, from, to) =>
      client.from('approval_decisions').select('id, approval_request_id, approval_stage_id, decided_by, decision, reason, created_at').in('approval_request_id', batch).order('id').range(from, to)),
  ])

  const versionById = new Map(versions.map((row) => [row.id, row]))
  const validityByVersion = latestByVersion(latestRequests)
  const editablePostIds = new Set(workshopSessions.map((row) => row.post_id))
  const drafts = posts.map((post) => {
    const version = versionById.get(post.current_version_id ?? '') ?? null
    const request = version ? requestByVersion.get(version.id) : undefined
    const ownStages = stages.filter((row) => row.approval_request_id === request?.id)
    const ownDecisions = decisions.filter((row) => row.approval_request_id === request?.id)
    // Nur die gerade offene Stufe: Wer in einer spaeteren prueft, erfaehrt der Autor erst, wenn sie offen ist.
    const openStage = request && !request.invalidated_at ? ownStages.find((row) => row.status === 'open' || row.status === 'stalled') : undefined
    const waitingIds = openStage && request ? waitingReviewers(openStage, ownStages, request, version?.created_by_user_id ?? null, ownDecisions) : []
    const returned = ownDecisions.filter((row) => row.decision !== 'approved').sort((a, b) => b.created_at.localeCompare(a.created_at))[0]
    return { post, version, request, openStage, waitingIds, returned }
  })

  const candidates = drafts.flatMap(({ post, version, request, openStage }): DecidableStageCandidate[] =>
    version && request && openStage?.reviewer_snapshot.some((entry) => entry.userId === auth.userId)
      ? [{ id: openStage.id, position: openStage.position, request, authorId: version.created_by_user_id, post: { department_id: post.department_id, team_id: post.team_id } }]
      : [])
  const userIds = new Set(drafts.flatMap(({ version, waitingIds, returned }) => [version?.created_by_user_id, returned?.decided_by, ...waitingIds]).filter((id) => typeof id === 'string'))
  const [decidable, profiles] = await Promise.all([
    candidates.length > 0 ? decidableStageIds(service, { organizationId, userId: auth.userId }, candidates) : new Set<string>(),
    fetchAllRowsForIds<{ id: string; display_name: string }>([...userIds], (batch, from, to) => client.from('profiles').select('id, display_name').in('id', batch).order('id').range(from, to)),
  ])
  const nameById = new Map(profiles.map((row) => [row.id, row.display_name]))
  const nameOf = (id: string | null) => (id ? (nameById.get(id) ?? null) : null)

  return new Map(drafts.map(({ post, version, request, openStage, waitingIds, returned }) => {
    const { status } = post
    const roles = rolesByScope.get(permissionScopeKey(toPermissionScope(organizationId, post.department_id, post.team_id))) ?? []
    const ownPublications = publications.filter((row) => row.post_version_id === version?.id)
    const isOwn = version !== null && version.created_by_user_id === auth.userId
    const canDecide = openStage !== undefined && decidable.has(openStage.id)
    const isOverdue = Boolean(openStage?.deadline_at && new Date(openStage.deadline_at).getTime() < Date.now())
    const approvalInvalidated = Boolean(version && validityByVersion.get(version.id)?.invalidated_at)
    const mayHaveAppeared = ownPublications.some((row) => POSSIBLY_PUBLISHED.includes(row.status))
    const approvalLapsed = approvalInvalidated && (status === 'approved' || status === 'scheduled') && !mayHaveAppeared
    const needsTime = status === 'scheduled' && ownPublications.some((row) => row.status === 'queued' && missedPublicationTime(row.scheduled_for))
    // Wie change_post_text(): mit post.edit jeden Beitrag, sonst den, den man selbst geschrieben hat.
    const mayWrite = version !== null && (hasPermission(roles, 'post.edit') || (hasPermission(roles, 'post.create') && (isOwn || editablePostIds.has(post.id))))
    const isDraft = status === 'draft_ready' || status === 'changes_requested'
    const canEdit = mayWrite && (isDraft || approvalLapsed)
    // Wie reresolve_approval_route: verwalten duerfen, aber nicht den eigenen Beitrag.
    const canRestart = status === 'awaiting_approval' && request !== undefined && (approvalInvalidated || isOverdue) && !isOwn && hasPermission(roles, 'department.manage')
    return [post.id, {
      id: post.id, organizationId, departmentId: post.department_id, teamId: post.team_id, status,
      group: postGroup({ status, isOwn, canDecide, canEdit, canPublish: hasPermission(roles, 'post.publish'), canRestart, approvalLapsed, needsTime, publicationStatuses: ownPublications.map((row) => row.status) }),
      scheduledFor: post.scheduled_for,
      needsTime,
      version: version ? { id: version.id, title: version.title, caption: version.caption, authorName: nameOf(version.created_by_user_id) } : null,
      isOwn,
      decision: openStage && canDecide ? { stageId: openStage.id, label: openStage.label, isMinorStage: openStage.is_minor_stage, isOverdue } : null,
      waitingFor: waitingIds.map(nameOf).filter((name) => name !== null),
      returned: returned ? { actorName: nameOf(returned.decided_by), reason: returned.reason } : null,
      approvalInvalidated,
      restartableApprovalId: canRestart ? request.id : null,
      canEdit,
      canChangeText: canEdit || (mayWrite && !mayHaveAppeared && (status === 'awaiting_approval' || status === 'approved')),
      canRewrite: canEdit && editablePostIds.has(post.id) && version.created_by_type === 'llm',
      canSubmit: isDraft && version !== null && hasPermission(roles, 'post.submit'),
      publications: ownPublications.map((row) => ({ id: row.id, platform: row.platform, status: row.status, scheduledFor: row.scheduled_for })),
    }]
  }))
}
