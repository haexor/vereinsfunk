import { describe, expect, it } from 'vitest'
import { ApiRequestError } from './apiClient'
import { postTextActions, submitErrorMessage, textErrorMessage } from './postText'

const state = (values: Record<string, unknown>) => ({ status: 'draft_ready', returned: null, approvalInvalidated: false, canEdit: true, canSubmit: true, ...values }) as Parameters<typeof postTextActions>[0]
const failure = (code: string, statusCode: number) => new ApiRequestError(code, statusCode)

describe('postTextActions', () => {
  it('asks to send a draft for approval first', () => {
    expect(postTextActions(state({}))).toEqual({ primary: 'submit', needsNewApproval: false })
  })

  it('asks to change the text first when someone returned the post', () => {
    expect(postTextActions(state({ status: 'changes_requested', returned: { actorName: 'Alex', reason: 'Neu' } })).primary).toBe('text')
    // Wer geprueft hat, ist nicht fuer alle lesbar.
    expect(postTextActions(state({ status: 'changes_requested' })).primary).toBe('text')
    expect(postTextActions(state({ status: 'changes_requested', approvalInvalidated: true })).primary).toBe('submit')
  })

  it('asks to change the text when the approval no longer counts, but not while it still does', () => {
    expect(postTextActions(state({ status: 'scheduled', canEdit: true, canSubmit: false }))).toEqual({ primary: 'text', needsNewApproval: true })
    expect(postTextActions(state({ status: 'approved', canEdit: false, canSubmit: false }))).toEqual({ primary: null, needsNewApproval: true })
    expect(postTextActions(state({ status: 'awaiting_approval', canEdit: false, canSubmit: false }))).toEqual({ primary: null, needsNewApproval: true })
  })
})

describe('error messages', () => {
  it('explains why a post could not be sent for approval', () => {
    expect(submitErrorMessage(failure('version_not_current', 409))).toContain('neuere Fassung')
    expect(submitErrorMessage(failure('only_author_as_reviewer', 422))).toContain('selbst')
    expect(submitErrorMessage(failure('empty_reviewer_snapshot', 422))).toContain('niemanden')
    expect(submitErrorMessage(new Error('offline'))).toContain('versuche es erneut')
  })

  it('warns that saving again replaces the text of someone else', () => {
    expect(textErrorMessage(failure('version_not_current', 409))).toContain('ersetzt')
    expect(textErrorMessage(failure('invalid_status', 409))).toContain('nicht mehr ändern')
    expect(textErrorMessage(failure('forbidden', 403))).toContain('nicht')
    expect(textErrorMessage(new Error('offline'))).toContain('versuche es erneut')
  })
})
