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
export function postStep(post: PostDetail): number | null {
  return approvalLapsed(post) ? 0 : STEP_BY_STATUS[post.status]
}

type PublicationStatus = PostDetail['publications'][number]['status']
const hasPublication = (post: PostDetail, ...statuses: PublicationStatus[]) => post.publications.some((item) => statuses.includes(item.status))

/** Freigegeben oder eingeplant, aber die Freigabe gilt nicht mehr und der Beitrag steht sicher noch nirgends. */
function approvalLapsed(post: PostDetail): boolean {
  return post.approvalInvalidated && (post.status === 'approved' || post.status === 'scheduled')
    && !hasPublication(post, 'uploading', 'processing', 'published', 'unknown', 'action_required')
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

/** Entscheidung seit dem letzten Einreichen; aeltere sind schon erledigt. Fehlt auch, wenn die Person sie nicht lesen darf. */
function currentDecision(post: PostDetail, kind: 'changes_requested' | 'rejected'): PostHistoryEntry | undefined {
  const submitted = post.history.findIndex((entry) => entry.kind === 'approval_requested' || entry.kind === 'version_created')
  return post.history.slice(0, submitted === -1 ? undefined : submitted).find((entry) => entry.kind === kind)
}

function decisionReason(entry: PostHistoryEntry | undefined): string {
  if (!entry) return 'Den Grund kannst du hier nicht sehen. Frag bitte bei der Person nach, die geprüft hat.'
  return entry.reason ?? 'Eine Begründung wurde nicht angegeben.'
}

const SOMETHING_CHANGED = 'hat sich etwas geändert, zum Beispiel ein Bild, der Spielplan oder eine Einwilligung.'

export interface PostSummary {
  title: string
  text: string
}

const APPROVAL_LAPSED: PostSummary = {
  title: 'Die Freigabe gilt nicht mehr',
  text: `Seit der Freigabe ${SOMETHING_CHANGED} Der Beitrag braucht eine neue Fassung und eine neue Freigabe.`,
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
      const request = currentDecision(post, 'changes_requested')
      if (!request && post.approvalInvalidated) {
        return { title: 'Der Beitrag braucht eine neue Freigabe', text: `Seit dem Einreichen ${SOMETHING_CHANGED} Prüfe den Beitrag und schick ihn noch einmal zur Freigabe.` }
      }
      return {
        title: request?.actorName ? `${request.actorName} wünscht eine Änderung` : 'Eine Änderung ist gewünscht',
        text: decisionReason(request),
      }
    }
    case 'awaiting_approval':
      if (post.approvalInvalidated) {
        return {
          title: 'Die Freigabe muss neu starten',
          text: `Seit dem Einreichen ${SOMETHING_CHANGED} Die Leitung kann die Freigabe unter „Freigaben“ neu auflösen.`,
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
      if (approvalLapsed(post)) return APPROVAL_LAPSED
      return { title: 'Freigegeben', text: 'Der Beitrag ist noch nicht eingeplant. Das geht im Moment über den Assistenten.' }
    case 'scheduled': {
      if (approvalLapsed(post)) return APPROVAL_LAPSED
      // Der Beitrag selbst bleibt eingeplant, wenn das Veroeffentlichen scheitert; was war, steht an der Veroeffentlichung.
      if (hasPublication(post, 'unknown', 'action_required')) {
        return { title: 'Unklar, ob der Beitrag erschienen ist', text: `${publicationResults(post)} Veröffentliche ihn nicht noch einmal, bevor du nachgesehen hast.` }
      }
      if (hasPublication(post, 'failed')) return { title: 'Das Veröffentlichen hat nicht geklappt', text: publicationResults(post) }
      if (hasPublication(post, 'uploading', 'processing')) return { title: 'Wird gerade veröffentlicht', text: publicationResults(post) }
      if (hasPublication(post, 'cancelled') && !hasPublication(post, 'queued')) return { title: 'Nicht mehr eingeplant', text: publicationResults(post) }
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
      return { title: 'Abgelehnt', text: decisionReason(currentDecision(post, 'rejected')) }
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
