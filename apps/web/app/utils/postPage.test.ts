import { PostStatusSchema, type PostDetail, type PostListItem } from '@vereinsfunk/contracts'
import { describe, expect, it } from 'vitest'
import { groupPosts, historyLabel, postAction, postLine, postStep, postSummary } from './postPage'

const post = (values: Partial<PostDetail>) => ({
  status: 'awaiting_approval', scheduledFor: null, decision: null, waitingFor: [], approvalInvalidated: false, restartableApprovalId: null, returned: null, isOwn: false, canEdit: false, publications: [], history: [],
  version: { id: 'v', title: 'Heimsieg', caption: 'Spiel gedreht!', authorName: 'Mika' }, ...values,
}) as PostDetail
const summary = (values: Partial<PostDetail>) => postSummary(post(values), 'Europe/Berlin')
const publication = (platform: string, status: string) => ({ id: platform, platform, status, scheduledFor: null }) as PostDetail['publications'][number]

describe('postStep', () => {
  it('places every status on the way from draft to published, a rejected post on none', () => {
    const steps = Object.fromEntries(PostStatusSchema.options.map((status) => [status, postStep(post({ status }))]))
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

  it('says who can restart an approval that is stuck', () => {
    expect(summary({ approvalInvalidated: true }).text).toContain('Leitung')
    expect(summary({ approvalInvalidated: true, restartableApprovalId: 'r' }).text).toContain('Starte die Freigabe neu')
    expect(summary({ waitingFor: ['Alex'], restartableApprovalId: 'r' })).toEqual({ title: 'Liegt bei Alex', text: 'Die Freigabe ist überfällig. Starte sie neu, wenn andere Personen prüfen sollen.' })
    expect(postLine(post({ waitingFor: ['Alex'], restartableApprovalId: 'r' }), 'Europe/Berlin')).toBe('Liegt bei Alex, überfällig')
  })

  it('shows who returned or rejected the post and why', () => {
    expect(summary({ status: 'changes_requested', returned: { actorName: 'Alex', reason: 'Neu' } })).toEqual({ title: 'Alex wünscht eine Änderung', text: 'Neu' })
    expect(summary({ status: 'cancelled', returned: { actorName: 'Alex', reason: 'Passt nicht' } })).toEqual({ title: 'Abgelehnt', text: 'Passt nicht' })
    const result = summary({ status: 'changes_requested', approvalInvalidated: true })
    expect(result.title).toBe('Der Beitrag braucht eine neue Freigabe')
    expect(result.text).toContain('Einwilligung')
  })

  it('does not claim that a reason is missing when the person may not read it', () => {
    for (const status of ['changes_requested', 'cancelled'] as const) {
      expect(summary({ status }).text, status).toContain('nicht sehen')
      expect(summary({ status }).text, status).not.toContain('nicht angegeben')
    }
  })

  it('asks for a new version when an approval no longer counts', () => {
    for (const status of ['approved', 'scheduled'] as const) {
      const values = { status, approvalInvalidated: true, publications: [publication('facebook', 'cancelled')] }
      expect(summary(values).title, status).toBe('Die Freigabe gilt nicht mehr')
      expect(postStep(post(values)), status).toBe(0)
    }
  })

  it('shows what became of a planned post once publishing has started', () => {
    const planned = (status: string, values: Partial<PostDetail> = {}) => summary({ status: 'scheduled', scheduledFor: '2027-03-13T09:00:00+00:00', publications: [publication('facebook', status)], ...values })
    expect(planned('action_required').title).toBe('Unklar, ob der Beitrag erschienen ist')
    expect(planned('action_required').text).toContain('nicht noch einmal')
    expect(planned('action_required', { approvalInvalidated: true }).title).toBe('Unklar, ob der Beitrag erschienen ist')
    expect(planned('failed')).toEqual({ title: 'Das Veröffentlichen hat nicht geklappt', text: 'Facebook: nicht erschienen.' })
    expect(planned('uploading').title).toBe('Wird gerade veröffentlicht')
    expect(planned('cancelled').title).toBe('Nicht mehr eingeplant')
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

describe('postLine', () => {
  const line = (values: Partial<PostDetail>) => postLine(post(values), 'Europe/Berlin')

  it('has a sentence for every status', () => {
    for (const status of PostStatusSchema.options) expect(line({ status, version: null }), status).not.toBe('')
  })

  it('says what a post needs', () => {
    const decision = { stageId: 's', label: 'Abteilung', isMinorStage: false, isOverdue: false, blockers: [] }
    expect(line({ decision })).toBe('Mika wartet auf deine Freigabe')
    expect(line({ decision, version: null })).toBe('Wartet auf deine Freigabe')
    expect(line({ waitingFor: ['Alex'] })).toBe('Liegt bei Alex')
    expect(line({ status: 'draft_ready', isOwn: true })).toBe('Dein Entwurf')
    expect(line({ status: 'draft_ready' })).toBe('Entwurf von Mika')
    expect(line({ status: 'approved' })).toBe('Freigegeben, aber noch nicht eingeplant')
    expect(line({ status: 'approved', approvalInvalidated: true })).toBe('Die Freigabe gilt nicht mehr')
  })

  it('names time and channels of planned and published posts', () => {
    const values = { scheduledFor: '2027-03-13T09:00:00+00:00', publications: [publication('instagram', 'queued'), publication('facebook', 'queued')] }
    expect(line({ ...values, status: 'scheduled', group: 'planned' })).toBe('Sa., 13. März, 10:00 Uhr, auf Instagram und Facebook')
    expect(line({ ...values, status: 'published', group: 'done' })).toBe('Sa., 13. März, 10:00 Uhr, auf Instagram und Facebook')
    expect(line({ status: 'published', group: 'done' })).toBe('Der Beitrag ist erschienen')
    expect(line({ status: 'scheduled', group: 'needs_you', publications: [publication('facebook', 'failed')] })).toBe('Das Veröffentlichen hat nicht geklappt')
  })

  it('names the action as a word', () => {
    expect(postAction(post({ decision: { stageId: 's', label: '', isMinorStage: false, isOverdue: false, blockers: [] } }))).toBe('Prüfen')
    expect(postAction(post({ canEdit: true }))).toBe('Weiter')
    expect(postAction(post({}))).toBe('Ansehen')
  })
})

describe('groupPosts', () => {
  const item = (id: string, group: string, scheduledFor: string | null = null) => ({ id, group, scheduledFor }) as PostListItem

  it('shows planned posts in the order they appear, everything else as delivered', () => {
    const groups = groupPosts([item('a', 'planned', '2027-03-14T09:00:00Z'), item('b', 'needs_you'), item('c', 'planned', '2027-03-13T09:00:00Z'), item('d', 'needs_you'), item('e', 'planned')])
    expect(groups.needs_you.map(({ id }) => id)).toEqual(['b', 'd'])
    expect(groups.planned.map(({ id }) => id)).toEqual(['c', 'a', 'e'])
    expect(groups.in_progress).toEqual([])
  })
})
