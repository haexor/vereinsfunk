import type { PostDetail, PostGroup, PostStatusValue } from '@vereinsfunk/contracts'

export interface PostGroupInput {
  status: PostStatusValue
  isOwn: boolean
  canDecide: boolean
  canEdit: boolean
  canPublish: boolean
  canRestart: boolean
  approvalLapsed: boolean
  needsTime: boolean
  publicationStatuses: readonly PostDetail['publications'][number]['status'][]
}

/** Ist beim Veroeffentlichen etwas schiefgegangen, oder fehlt eine neue Zeit? Der Beitrag selbst bleibt dann auf "scheduled" stehen. */
function publishingStuck({ status, needsTime, publicationStatuses }: PostGroupInput): boolean {
  if (status === 'failed' || status === 'partially_published' || needsTime) return true
  return status === 'scheduled' && (
    publicationStatuses.some((item) => item === 'failed' || item === 'unknown' || item === 'action_required')
    || (publicationStatuses.length > 0 && publicationStatuses.every((item) => item === 'cancelled'))
  )
}

/** Gruppe eines Beitrags in der Liste. "Braucht dich" nur, wenn die Person den naechsten Schritt selbst tun kann. */
export function postGroup(post: PostGroupInput): PostGroup {
  if (post.status === 'published' || post.status === 'cancelled') return 'done'
  if (post.canDecide || post.canRestart) return 'needs_you'
  if (post.status === 'changes_requested' || post.approvalLapsed) return post.isOwn && post.canEdit ? 'needs_you' : 'in_progress'
  if (post.status === 'approved' || publishingStuck(post)) return post.canPublish ? 'needs_you' : 'in_progress'
  return post.status === 'scheduled' || post.status === 'publishing' ? 'planned' : 'in_progress'
}
