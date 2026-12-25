import { PostStatusSchema, type PostDetail } from '@vereinsfunk/contracts'
import { describe, expect, it } from 'vitest'
import { historyLabel, postStep, postSummary } from './postPage'

const post = (values: Partial<PostDetail>) => ({
  status: 'awaiting_approval', scheduledFor: null, decision: null, waitingFor: [], approvalInvalidated: false, canEdit: false, publications: [], history: [],
  version: { id: 'v', title: 'Heimsieg', caption: 'Spiel gedreht!', authorName: 'Mika' }, ...values,
}) as PostDetail
const summary = (values: Partial<PostDetail>) => postSummary(post(values), 'Europe/Berlin')
const publication = (platform: string, status: string) => ({ id: platform, platform, status, scheduledFor: null }) as PostDetail['publications'][number]

describe('postStep', () => {
  it('places every status on the way from draft to published, a rejected post on none', () => {
    const steps = Object.fromEntries(PostStatusSchema.options.map((status) => [status, postStep(status)]))
    expect(steps).toEqual({
      draft: 0, facts_required: 0, generating: 0, draft_ready: 0, render_queued: 0, rendering: 0, changes_requested: 0,
      awaiting_approval: 1, approved: 2, scheduled: 3, publishing: 3, partially_published: 3, failed: 3, published: 4, cancelled: null,
    })
  })
})

describe('postSummary', () => {
  it('asks the reviewer and names the author', () => {
    const decision = { stageId: 's', label: 'Abteilung', isMinorStage: false, isOverdue: false, blockers: [] }
    expect(summary({ decision })).toEqual({ title: 'Kann der Beitrag so raus?', text: 'Mika bittet dich um die Freigabe.' })
  })

  it('says whose turn it is', () => {
    expect(summary({ waitingFor: ['Alex', 'Sam'] }).title).toBe('Liegt bei Alex oder Sam')
    expect(summary({ waitingFor: ['Alex', 'Sam', 'Toni', 'Kim'] }).title).toBe('Liegt bei Alex, Sam oder 2 weiteren')
    expect(summary({}).title).toBe('Wartet auf Freigabe')
  })

  it('explains an approval that no longer counts instead of naming reviewers', () => {
    expect(summary({ approvalInvalidated: true, waitingFor: ['Alex'] }).title).toBe('Die Freigabe muss neu starten')
  })

  it('shows the reason of the latest change request', () => {
    const entry = (reason: string, kind = 'changes_requested') => ({ id: reason, kind, actorName: 'Alex', reason, createdAt: '' }) as PostDetail['history'][number]
    expect(summary({ status: 'changes_requested', history: [entry('Neu'), entry('Alt')] })).toEqual({ title: 'Alex wünscht eine Änderung', text: 'Neu' })
    expect(summary({ status: 'cancelled', history: [entry('Passt nicht', 'rejected')] })).toEqual({ title: 'Abgelehnt', text: 'Passt nicht' })
  })

  it('does not promise that a planned post appears on its own', () => {
    const planned = summary({ status: 'scheduled', scheduledFor: '2027-03-13T09:00:00+00:00', publications: [publication('instagram', 'queued')] })
    expect(planned.title).toBe('Eingeplant für Sa., 13. März, 10:00 Uhr')
    expect(planned.text).toContain('von Hand')
  })

  it('never calls an unclear result a failure', () => {
    const text = summary({ status: 'partially_published', publications: [publication('instagram', 'published'), publication('facebook', 'unknown')] }).text
    expect(text).toBe('Instagram: erschienen. Facebook: unklar, bitte dort nachsehen.')
    expect(summary({ status: 'failed', publications: [publication('facebook', 'failed')] }).text).toBe('Facebook: nicht erschienen.')
  })

  it('has a sentence for every status', () => {
    for (const status of PostStatusSchema.options) expect(summary({ status, version: null }).title, status).not.toBe('')
  })
})

describe('historyLabel', () => {
  it('names the person when known', () => {
    expect(historyLabel({ kind: 'approved', actorName: 'Alex' })).toBe('Freigegeben von Alex')
    expect(historyLabel({ kind: 'approval_requested', actorName: null })).toBe('Zur Freigabe geschickt')
  })
})
