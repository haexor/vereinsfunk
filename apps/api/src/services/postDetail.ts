import { PostDetailSchema, type PostDetail, type PostHistoryEntry } from '@vereinsfunk/contracts'
import { hasPermission } from '@vereinsfunk/authorization'
import { CAPTION_LIMITS, type Platform } from '@vereinsfunk/publishing'
import { fetchAllRows, fetchAllRowsForIds } from '../supabase.js'
import { resolveAvailableChannelIdsForPostVersion } from './channelAvailability.js'
import { computeMediaGateBlockersForPostVersion, HARD_PUBLISH_BLOCKERS } from './mediaGate.js'
import { resolveScopedEffectiveConfig } from './policyRules.js'
import { signedPostMedia } from './postMedia.js'
import { POST_COLUMNS, loadPostStates, type PostClients, type PostRow } from './postStates.js'
import { toPermissionScope } from './scopeAuthorization.js'

interface DecisionRow { id: string; decided_by: string; decision: 'approved' | 'changes_requested' | 'rejected'; reason: string | null; created_at: string }

// Deckungsgleich mit delete_post_if_deletable (Migration 2026122504).
const DELETABLE_STATUSES = ['draft', 'facts_required', 'generating', 'draft_ready', 'changes_requested']

/** Was mit dem Beitrag geschah, ueber alle Fassungen. Neueste zuerst. */
async function loadHistory({ client }: PostClients, postId: string): Promise<PostHistoryEntry[]> {
  const [versions, requests] = await Promise.all([
    fetchAllRows<{ id: string; created_by_user_id: string | null; created_at: string }>((from, to) =>
      client.from('post_versions').select('id, created_by_user_id, created_at').eq('post_id', postId).order('id').range(from, to)),
    fetchAllRows<{ id: string; created_at: string }>((from, to) => client.from('approval_requests').select('id, created_at').eq('post_id', postId).order('id').range(from, to)),
  ])
  const requestIds = requests.map((row) => row.id)
  const [decisions, routeChanges] = await Promise.all([
    fetchAllRowsForIds<DecisionRow>(requestIds, (batch, from, to) => client.from('approval_decisions').select('id, decided_by, decision, reason, created_at').in('approval_request_id', batch).order('id').range(from, to)),
    fetchAllRowsForIds<{ id: string; changed_by: string; reason: string; created_at: string }>(requestIds, (batch, from, to) =>
      client.from('approval_route_changes').select('id, changed_by, reason, created_at').in('approval_request_id', batch).order('id').range(from, to)),
  ])
  const userIds = new Set([...versions.map((row) => row.created_by_user_id), ...decisions.map((row) => row.decided_by), ...routeChanges.map((row) => row.changed_by)].filter((id) => id !== null))
  const profiles = await fetchAllRowsForIds<{ id: string; display_name: string }>([...userIds], (batch, from, to) => client.from('profiles').select('id, display_name').in('id', batch).order('id').range(from, to))
  const nameById = new Map(profiles.map((row) => [row.id, row.display_name]))
  const nameOf = (id: string | null) => (id ? (nameById.get(id) ?? null) : null)

  // Bei gleicher Uhrzeit bleibt diese Reihenfolge: das Spaetere im Ablauf zuerst.
  return [
    ...decisions.map((row) => ({ id: row.id, kind: row.decision, actorName: nameOf(row.decided_by), reason: row.reason, createdAt: row.created_at })),
    ...routeChanges.map((row) => ({ id: row.id, kind: 'route_changed' as const, actorName: nameOf(row.changed_by), reason: row.reason, createdAt: row.created_at })),
    // Wer eingereicht hat, steht nur im Audit-Protokoll.
    ...requests.map((row) => ({ id: row.id, kind: 'approval_requested' as const, actorName: null, reason: null, createdAt: row.created_at })),
    ...versions.map((row) => ({ id: row.id, kind: 'version_created' as const, actorName: nameOf(row.created_by_user_id), reason: null, createdAt: row.created_at })),
  ].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

/** War der Beitrag je in der Freigabe oder eingeplant? Auch dann, wenn die Person das nicht lesen darf. */
async function hasApprovalHistory(service: PostClients['service'], organizationId: string, postId: string): Promise<boolean> {
  const [requests, publications] = await Promise.all([
    service.from('approval_requests').select('id').eq('organization_id', organizationId).eq('post_id', postId).limit(1),
    service.from('publications').select('id, post_versions!inner(post_id)').eq('organization_id', organizationId).eq('post_versions.post_id', postId).limit(1),
  ])
  if (requests.error) throw requests.error
  if (publications.error) throw publications.error
  return requests.data.length > 0 || publications.data.length > 0
}

/** Kanaele, auf denen die aktuelle Fassung erscheinen darf, mit Namen. */
async function loadChannels({ client }: PostClients, post: PostRow): Promise<Omit<NonNullable<PostDetail['publishing']>['channels'][number], 'needsPicture' | 'isTextTooLong'>[]> {
  const version = await client.from('post_versions').select('effective_config_snapshot').eq('id', post.current_version_id!).limit(1)
  if (version.error) throw version.error
  const available = await resolveAvailableChannelIdsForPostVersion(client, {
    organizationId: post.organization_id, departmentId: post.department_id, teamId: post.team_id, effectiveConfigSnapshot: version.data[0]?.effective_config_snapshot,
  })
  const channels = await fetchAllRowsForIds<{ id: string; platform: string; display_name: string }>(available, (batch, from, to) =>
    client.from('social_connections').select('id, platform, display_name').in('id', batch).order('platform').order('id').range(from, to))
  return channels.filter((row) => available.includes(row.id)).map((row) => ({ id: row.id, platform: row.platform, name: row.display_name }))
}

/**
 * Alles fuer die Seite eines Beitrags; null, wenn die Person ihn nicht sehen darf. Was sie sieht,
 * entscheidet RLS ueber den Nutzer-Client. Der Service-Client kommt erst danach dazu (postStates.ts,
 * postMedia.ts).
 */
export async function loadPostDetail(clients: PostClients, auth: { userId: string; accessToken: string }, postId: string, isPublishingEnabled: () => Promise<boolean>): Promise<PostDetail | null> {
  const { client, service, roleProvider } = clients
  const found = await client.from('posts').select(POST_COLUMNS).eq('id', postId).maybeSingle()
  if (found.error) throw found.error
  if (!found.data) return null
  const post = found.data as unknown as PostRow
  const { organization_id: organizationId, department_id: departmentId, team_id: teamId } = post

  const [states, history, roles] = await Promise.all([
    loadPostStates(clients, auth, organizationId, [post]),
    loadHistory(clients, postId),
    roleProvider.rolesForScope(auth, toPermissionScope(organizationId, departmentId, teamId)),
  ])
  const state = states.get(post.id)!
  const versionId = state.version?.id
  const mayDelete = DELETABLE_STATUSES.includes(post.status) && hasPermission(roles, 'post.edit')
  // Wie in den Einplanungs-RPCs: Veroeffentlichen darf, wer es in der Abteilung oder im Verein darf.
  const mayPublish = versionId !== undefined && hasPermission(roles, 'post.publish')
  const canSchedule = mayPublish && !state.approvalInvalidated && state.status === 'approved'
  const canCancel = mayPublish && (state.status === 'scheduled' || state.status === 'partially_published')
    && state.publications.some((item) => item.status === 'queued' || item.status === 'failed')
  // Ohne gueltige Freigabe gibt es keine neue Zeit, aufgeben laesst sich ein Kanal trotzdem.
  const canChange = canCancel && !state.approvalInvalidated
  const [media, blockers, hasHistory, isEnabled, channels] = await Promise.all([
    versionId ? signedPostMedia(service, organizationId, [versionId]) : null,
    versionId && (state.decision || canSchedule || canChange)
      ? resolveScopedEffectiveConfig(service, organizationId, departmentId, teamId).then((config) =>
          computeMediaGateBlockersForPostVersion(service, versionId, departmentId, { consentExpiresOnLeave: config.policies.consentExpiresOnLeave }))
      : [],
    mayDelete ? hasApprovalHistory(service, organizationId, post.id) : false,
    canSchedule || canCancel ? isPublishingEnabled() : false,
    canSchedule ? loadChannels(clients, post) : [],
  ])
  const postMedia = (versionId && media?.get(versionId)) || []
  return PostDetailSchema.parse({
    ...state,
    media: postMedia,
    decision: state.decision && { ...state.decision, blockers },
    canDelete: mayDelete && !hasHistory,
    publishing: canSchedule || canCancel
      ? { isEnabled, canSchedule, canChange, canCancel, blockers: blockers.filter((blocker) => HARD_PUBLISH_BLOCKERS.includes(blocker)),
          // Wie MetaPublisher.validate() (packages/publishing).
          channels: channels.map((channel) => ({
            ...channel,
            needsPicture: channel.platform === 'instagram' && postMedia.length === 0,
            isTextTooLong: (state.version?.caption.length ?? 0) > (CAPTION_LIMITS[channel.platform as Platform] ?? Infinity),
          })) }
      : null,
    history,
  })
}
