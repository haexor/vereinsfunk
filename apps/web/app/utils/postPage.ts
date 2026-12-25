import type { PostDetail, PostHistoryEntry, PostStatusValue, SocialPlatform } from '@vereinsfunk/contracts'
import { platformLabels } from '../composables/platformLabels'
import { formatDay } from './startPage'

// Plan 060: Stand und naechster Schritt eines Beitrags in Worten, ohne Netz und ohne Vue.

export const POST_STEPS = ['Entwurf', 'Freigabe', 'Einplanen', 'Erscheint'] as const

const STEP_BY_STATUS: Record<PostStatusValue, number | null> = {
  draft: 0, facts_required: 0, generating: 0, draft_ready: 0, render_queued: 0, rendering: 0, changes_requested: 0,
  awaiting_approval: 1,
  approved: 2,
  scheduled: 3, publishing: 3, partially_published: 3, failed: 3,
  published: 4,
  cancelled: null,
}

/** Aktuelle Station in POST_STEPS; hinter der letzten, wenn der Beitrag erschienen ist; null, wenn er abgelehnt ist. */
export function postStep(status: PostStatusValue): number | null {
  return STEP_BY_STATUS[status]
}

const PUBLICATION_RESULTS: Record<PostDetail['publications'][number]['status'], string> = {
  queued: 'noch nicht veröffentlicht',
  uploading: 'wird gerade veröffentlicht',
  processing: 'wird gerade veröffentlicht',
  published: 'erschienen',
  failed: 'nicht erschienen',
  // Der Beitrag kann trotzdem erschienen sein (ADR-007): nie als Fehlschlag darstellen.
  unknown: 'unklar, bitte dort nachsehen',
  action_required: 'unklar, bitte dort nachsehen',
  cancelled: 'nicht mehr eingeplant',
}

function platformName(platform: string): string {
  return platformLabels[platform as SocialPlatform] ?? platform
}

function publicationResults(post: PostDetail): string {
  return post.publications.map((item) => `${platformName(item.platform)}: ${PUBLICATION_RESULTS[item.status]}.`).join(' ')
}

function reviewerNames(names: readonly string[]): string {
  if (names.length <= 2) return names.join(' oder ')
  const others = names.length - 2
  return `${names.slice(0, 2).join(', ')} oder ${others === 1 ? 'einer weiteren Person' : `${others} weiteren`}`
}

function latest(post: PostDetail, kind: PostHistoryEntry['kind']): PostHistoryEntry | undefined {
  return post.history.find((entry) => entry.kind === kind)
}

export interface PostSummary {
  title: string
  text: string
}

/** Was gerade ist und was als Naechstes passiert. */
export function postSummary(post: PostDetail, timeZone: string): PostSummary {
  switch (post.status) {
    case 'draft':
    case 'facts_required':
      return { title: 'Noch ohne fertigen Text', text: 'Sobald ein Text übernommen ist, erscheint er hier.' }
    case 'generating':
    case 'render_queued':
    case 'rendering':
      return { title: 'Wird gerade erstellt', text: 'Du musst nichts tun. Lade die Seite in ein paar Minuten neu.' }
    case 'draft_ready':
      return { title: 'Noch nicht zur Freigabe geschickt', text: 'Erst mit einer Freigabe kann der Beitrag erscheinen.' }
    case 'changes_requested': {
      const request = latest(post, 'changes_requested')
      return {
        title: request?.actorName ? `${request.actorName} wünscht eine Änderung` : 'Eine Änderung ist gewünscht',
        text: request?.reason ?? 'Eine Begründung wurde nicht angegeben.',
      }
    }
    case 'awaiting_approval':
      if (post.approvalInvalidated) {
        return {
          title: 'Die Freigabe muss neu starten',
          text: 'Seit dem Einreichen hat sich etwas geändert, zum Beispiel ein Bild oder eine Einwilligung. Die Leitung kann die Freigabe unter „Freigaben“ neu auflösen.',
        }
      }
      if (post.decision) {
        const author = post.version?.authorName
        return { title: 'Kann der Beitrag so raus?', text: author ? `${author} bittet dich um die Freigabe.` : 'Du kannst ihn freigeben oder zurückgeben.' }
      }
      return {
        title: post.waitingFor.length > 0 ? `Liegt bei ${reviewerNames(post.waitingFor)}` : 'Wartet auf Freigabe',
        text: 'Du musst gerade nichts tun.',
      }
    case 'approved':
      return { title: 'Freigegeben', text: 'Der Beitrag ist noch nicht eingeplant. Das geht im Moment über den Assistenten.' }
    case 'scheduled': {
      const time = post.scheduledFor
        ? `${formatDay(post.scheduledFor, timeZone)}, ${new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit', timeZone }).format(new Date(post.scheduledFor))} Uhr`
        : null
      return { title: time ? `Eingeplant für ${time}` : 'Eingeplant', text: 'Zur geplanten Zeit muss ihn im Moment noch jemand von Hand über den Assistenten veröffentlichen.' }
    }
    case 'publishing':
      return { title: 'Wird gerade veröffentlicht', text: publicationResults(post) }
    case 'partially_published':
      return { title: 'Nicht überall erschienen', text: publicationResults(post) }
    case 'failed':
      return { title: 'Das Veröffentlichen hat nicht geklappt', text: publicationResults(post) }
    case 'published':
      return { title: 'Der Beitrag ist erschienen', text: publicationResults(post) }
    case 'cancelled':
      return { title: 'Abgelehnt', text: latest(post, 'rejected')?.reason ?? 'Eine Begründung wurde nicht angegeben.' }
  }
}

const HISTORY_LABELS: Record<PostHistoryEntry['kind'], string> = {
  version_created: 'Fassung erstellt',
  approval_requested: 'Zur Freigabe geschickt',
  approved: 'Freigegeben',
  changes_requested: 'Änderung gewünscht',
  rejected: 'Abgelehnt',
  route_changed: 'Freigabe neu aufgelöst',
}

export function historyLabel(entry: Pick<PostHistoryEntry, 'kind' | 'actorName'>): string {
  return entry.actorName ? `${HISTORY_LABELS[entry.kind]} von ${entry.actorName}` : HISTORY_LABELS[entry.kind]
}
