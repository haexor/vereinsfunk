import type { PostGroup, PostHistoryEntry, PostListItem, PostState, PostStatusValue, SocialPlatform } from '@vereinsfunk/contracts'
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
export function postStep(post: PostState): number | null {
  return approvalLapsed(post) ? 0 : STEP_BY_STATUS[post.status]
}

type PublicationStatus = PostState['publications'][number]['status']
const hasPublication = (post: PostState, ...statuses: PublicationStatus[]) => post.publications.some((item) => statuses.includes(item.status))

/** Freigegeben oder eingeplant, aber die Freigabe gilt nicht mehr und der Beitrag steht sicher noch nirgends. */
function approvalLapsed(post: PostState): boolean {
  return post.approvalInvalidated && (post.status === 'approved' || post.status === 'scheduled')
    && !hasPublication(post, 'uploading', 'processing', 'published', 'unknown', 'action_required')
}

const PUBLICATION_RESULTS: Record<PostState['publications'][number]['status'], string> = {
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

function publicationResults(post: PostState): string {
  const current = post.publications.filter((item) => item.status !== 'cancelled')
  return (current.length ? current : post.publications).map((item) => `${platformName(item.platform)}: ${PUBLICATION_RESULTS[item.status]}.`).join(' ')
}

/** Die Plattformen des Beitrags als Aufzaehlung; null, wenn es keine gibt. */
function platformList(post: PostState): string | null {
  const platforms = [...new Set(post.publications.filter((item) => item.status !== 'cancelled').map((item) => platformName(item.platform)))]
  return platforms.length ? new Intl.ListFormat('de').format(platforms) : null
}

function reviewerNames(names: readonly string[]): string {
  if (names.length <= 2) return names.join(' oder ')
  const others = names.length - 2
  return `${names.slice(0, 2).join(', ')} oder ${others === 1 ? 'einer weiteren Person' : `${others} weiteren`}`
}

function returnReason(returned: PostState['returned']): string {
  if (!returned) return 'Den Grund kannst du hier nicht sehen. Frag bitte bei der Person nach, die geprüft hat.'
  return returned.reason ?? 'Eine Begründung wurde nicht angegeben.'
}

function scheduledTime(post: PostState, timeZone: string): string | null {
  if (!post.scheduledFor) return null
  const time = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit', timeZone }).format(new Date(post.scheduledFor))
  return `${formatDay(post.scheduledFor, timeZone)}, ${time} Uhr`
}

const SOMETHING_CHANGED = 'hat sich etwas geändert, zum Beispiel ein Bild, der Spielplan oder eine Einwilligung.'

export interface PostSummary {
  title: string
  text: string
}

const APPROVAL_LAPSED: PostSummary = {
  title: 'Die Freigabe gilt nicht mehr',
  text: `Seit der Freigabe ${SOMETHING_CHANGED} Prüfe den Text, speichere ihn und schick den Beitrag noch einmal zur Freigabe.`,
}

/** Was gerade ist und was als Naechstes passiert. */
export function postSummary(post: PostState, timeZone: string): PostSummary {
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
      if (!post.returned && post.approvalInvalidated) {
        return { title: 'Der Beitrag braucht eine neue Freigabe', text: `Seit dem Einreichen ${SOMETHING_CHANGED} Prüfe den Beitrag und schick ihn noch einmal zur Freigabe.` }
      }
      return {
        title: post.returned?.actorName ? `${post.returned.actorName} wünscht eine Änderung` : 'Eine Änderung ist gewünscht',
        text: returnReason(post.returned),
      }
    }
    case 'awaiting_approval':
      if (post.approvalInvalidated) {
        return {
          title: 'Die Freigabe muss neu starten',
          text: `Seit dem Einreichen ${SOMETHING_CHANGED} ${post.restartableApprovalId ? 'Starte die Freigabe neu, damit jemand den Beitrag prüfen kann.' : 'Die Leitung kann die Freigabe neu starten.'}`,
        }
      }
      if (post.decision) {
        const author = post.version?.authorName
        return { title: 'Kann der Beitrag so raus?', text: author && !post.isOwn ? `${author} bittet dich um die Freigabe.` : 'Du kannst ihn freigeben oder zurückgeben.' }
      }
      return {
        title: post.waitingFor.length > 0 ? `Liegt bei ${reviewerNames(post.waitingFor)}` : 'Wartet auf Freigabe',
        text: post.restartableApprovalId ? 'Die Freigabe ist überfällig. Starte sie neu, wenn andere Personen prüfen sollen.' : 'Du musst gerade nichts tun.',
      }
    case 'approved':
      if (approvalLapsed(post)) return APPROVAL_LAPSED
      return { title: 'Freigegeben', text: post.group === 'needs_you' ? 'Wähle, wo und wann der Beitrag erscheint. Das passiert dann von selbst.' : 'Der Beitrag ist noch nicht eingeplant.' }
    case 'scheduled': {
      if (approvalLapsed(post)) return APPROVAL_LAPSED
      // Der Beitrag selbst bleibt eingeplant, wenn das Veroeffentlichen scheitert; was war, steht an der Veroeffentlichung.
      if (hasPublication(post, 'unknown', 'action_required')) {
        return { title: 'Unklar, ob der Beitrag erschienen ist', text: `${publicationResults(post)} Veröffentliche ihn nicht noch einmal, bevor du nachgesehen hast.` }
      }
      if (hasPublication(post, 'failed')) return { title: 'Das Veröffentlichen hat nicht geklappt', text: publicationResults(post) }
      if (hasPublication(post, 'uploading', 'processing')) return { title: 'Wird gerade veröffentlicht', text: publicationResults(post) }
      if (hasPublication(post, 'cancelled') && !hasPublication(post, 'queued')) return { title: 'Nicht mehr eingeplant', text: publicationResults(post) }
      const partly = hasPublication(post, 'published') ? publicationResults(post) : null
      if (post.needsTime) {
        return post.scheduledFor
          ? { title: 'Der Termin ist verstrichen', text: partly ?? 'Der Beitrag ist nicht erschienen. Er braucht eine neue Zeit.' }
          : { title: 'Noch ohne Zeit', text: partly ?? 'Der Beitrag braucht eine Zeit, damit er erscheint.' }
      }
      const time = scheduledTime(post, timeZone)
      const platforms = platformList(post)
      const isDue = isPublishing(post)
      return {
        title: isDue ? 'Erscheint in den nächsten Minuten' : time ? `Eingeplant für ${time}` : 'Eingeplant',
        text: partly ?? (platforms ? `Erscheint von selbst auf ${platforms}.` : 'Es ist kein Kanal dafür eingetragen.'),
      }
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
      return { title: 'Abgelehnt', text: returnReason(post.returned) }
  }
}

/** Laeuft das Veroeffentlichen gerade, oder ist die Zeit eben gekommen? */
export function isPublishing(post: PostState): boolean {
  if (hasPublication(post, 'uploading')) return true
  return post.status === 'scheduled' && !post.needsTime && hasPublication(post, 'queued') && post.scheduledFor !== null && Date.parse(post.scheduledFor) <= Date.now()
}

/** Stand eines Beitrags in einem Satz, fuer die Liste. */
export function postLine(post: PostState, timeZone: string): string {
  const author = post.version?.authorName
  if (post.decision) return author ? `${author} wartet auf deine Freigabe` : 'Wartet auf deine Freigabe'
  if (post.status === 'draft_ready') return post.isOwn ? 'Dein Entwurf' : author ? `Entwurf von ${author}` : 'Entwurf'
  if (post.status === 'approved' && !approvalLapsed(post)) return 'Freigegeben, aber noch nicht eingeplant'
  const { title } = postSummary(post, timeZone)
  if (post.restartableApprovalId && !post.approvalInvalidated) return `${title}, überfällig`
  const time = scheduledTime(post, timeZone)
  if (!time || (post.status !== 'published' && title !== `Eingeplant für ${time}`)) return title
  const platforms = platformList(post)
  return platforms ? `${time}, auf ${platforms}` : time
}

/** Was die Person mit dem Beitrag tun kann, als Wort am Ende der Zeile. */
export function postAction(post: PostState): string {
  if (post.decision) return 'Prüfen'
  if (post.canEdit) return 'Weiter'
  if (post.group !== 'needs_you') return 'Ansehen'
  return post.status === 'approved' ? 'Einplanen' : post.needsTime ? 'Zeit wählen' : 'Ansehen'
}

/** Beitraege je Gruppe. Geplante in der Reihenfolge, in der sie erscheinen, alle anderen wie geliefert. */
export function groupPosts(posts: readonly PostListItem[]): Record<PostGroup, PostListItem[]> {
  const groups: Record<PostGroup, PostListItem[]> = { needs_you: [], in_progress: [], planned: [], done: [] }
  for (const post of posts) groups[post.group].push(post)
  const time = (post: PostListItem) => (post.scheduledFor ? Date.parse(post.scheduledFor) : Infinity)
  groups.planned.sort((a, b) => (time(a) < time(b) ? -1 : time(a) > time(b) ? 1 : 0))
  return groups
}

const HISTORY_LABELS: Record<PostHistoryEntry['kind'], string> = {
  version_created: 'Fassung erstellt',
  approval_requested: 'Zur Freigabe geschickt',
  approved: 'Freigegeben',
  changes_requested: 'Änderung gewünscht',
  rejected: 'Abgelehnt',
  route_changed: 'Freigabe neu gestartet',
}

export function historyLabel(entry: Pick<PostHistoryEntry, 'kind' | 'actorName'>): string {
  return entry.actorName ? `${HISTORY_LABELS[entry.kind]} von ${entry.actorName}` : HISTORY_LABELS[entry.kind]
}
