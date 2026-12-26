import { PostGroupSchema, PostStatusSchema } from '@vereinsfunk/contracts'
import { describe, expect, it } from 'vitest'
import { postGroup, type PostGroupInput } from './postGroup.js'

const group = (values: Partial<PostGroupInput>) => postGroup({
  status: 'awaiting_approval', isOwn: false, canDecide: false, canEdit: false, canPublish: false, canRestart: false, approvalLapsed: false, needsTime: false, publicationStatuses: [], ...values,
})
const everyRight = { isOwn: true, canDecide: false, canEdit: true, canPublish: true, canRestart: false }

describe('postGroup', () => {
  it('puts every status in one group, with and without rights', () => {
    for (const status of PostStatusSchema.options) {
      expect(PostGroupSchema.options, status).toContain(group({ status }))
      expect(PostGroupSchema.options, status).toContain(group({ status, ...everyRight }))
    }
  })

  it('asks nobody without rights to do anything', () => {
    for (const status of PostStatusSchema.options) expect(group({ status }), status).not.toBe('needs_you')
  })

  it('needs the reviewer and whoever can restart a stuck approval', () => {
    expect(group({ canDecide: true })).toBe('needs_you')
    expect(group({ canRestart: true })).toBe('needs_you')
    expect(group({ isOwn: true, canEdit: true })).toBe('in_progress')
  })

  it('needs the author when a post came back, but leaves drafts in progress', () => {
    expect(group({ status: 'changes_requested', isOwn: true, canEdit: true })).toBe('needs_you')
    expect(group({ status: 'changes_requested', canEdit: true })).toBe('in_progress')
    expect(group({ status: 'draft_ready', isOwn: true, canEdit: true })).toBe('in_progress')
  })

  it('needs someone who may publish once a post is approved', () => {
    expect(group({ status: 'approved', canPublish: true })).toBe('needs_you')
    expect(group({ status: 'approved', isOwn: true, canEdit: true })).toBe('in_progress')
  })

  it('needs the author, not the publisher, when an approval no longer counts', () => {
    for (const status of ['approved', 'scheduled'] as const) {
      expect(group({ status, approvalLapsed: true, isOwn: true, canEdit: true }), status).toBe('needs_you')
      expect(group({ status, approvalLapsed: true, canPublish: true }), status).toBe('in_progress')
    }
  })

  it('does not leave a post under planned when publishing went wrong', () => {
    for (const status of ['failed', 'unknown', 'action_required', 'cancelled'] as const) {
      expect(group({ status: 'scheduled', publicationStatuses: [status], canPublish: true }), status).toBe('needs_you')
      expect(group({ status: 'scheduled', publicationStatuses: [status] }), status).toBe('in_progress')
    }
    expect(group({ status: 'scheduled', publicationStatuses: ['queued'], canPublish: true })).toBe('planned')
    expect(group({ status: 'scheduled', publicationStatuses: ['queued', 'cancelled'], canPublish: true })).toBe('planned')
    expect(group({ status: 'failed', canPublish: true })).toBe('needs_you')
  })

  it('asks for a new time when the planned one has passed', () => {
    const missed = { status: 'scheduled', needsTime: true, publicationStatuses: ['queued'] } as const
    expect(group({ ...missed, canPublish: true })).toBe('needs_you')
    expect(group(missed)).toBe('in_progress')
  })
})
