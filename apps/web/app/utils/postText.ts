import type { PostState } from '@vereinsfunk/contracts'
import { ApiRequestError } from './apiClient'

// Plan 060: Text aendern und zur Freigabe schicken, und was dabei schiefgehen kann, in Worten.

/** Was von beidem gerade dran ist, und ob eine laufende oder erteilte Freigabe mit dem Aendern verfaellt. */
export function postTextActions(post: PostState): { primary: 'submit' | 'text' | null; needsNewApproval: boolean } {
  const needsNewApproval = post.status === 'awaiting_approval' || post.status === 'approved' || post.status === 'scheduled'
  // Wer eine Aenderung gewuenscht bekommt, soll nicht zuerst denselben Text noch einmal einreichen.
  const wantsChange = post.status === 'changes_requested' && (post.returned !== null || !post.approvalInvalidated)
  if (post.canSubmit && !wantsChange) return { primary: 'submit', needsNewApproval }
  return { primary: post.canEdit ? 'text' : post.canSubmit ? 'submit' : null, needsNewApproval }
}

const TRY_AGAIN = 'Das hat nicht geklappt. Bitte versuche es erneut.'

const SUBMIT_MESSAGES: Record<string, string> = {
  forbidden: 'Du darfst diesen Beitrag nicht zur Freigabe schicken.',
  invalid_status: 'Der Beitrag ist schon in der Freigabe oder kein Entwurf mehr.',
  version_not_current: 'Inzwischen gibt es eine neuere Fassung. Sieh sie dir an und schick sie dann zur Freigabe.',
  minor_stage_required: 'Der Beitrag braucht eine Prüfung zum Schutz Minderjähriger, aber niemand ist dafür eingetragen. Bitte wende dich an die Vereinsleitung.',
  review_required: 'Der Beitrag muss geprüft werden, aber niemand ist dafür eingetragen. Bitte wende dich an die Vereinsleitung.',
  unfulfillable_stage: 'Für diesen Beitrag gibt es gerade niemanden, der ihn prüfen darf. Bitte wende dich an die Vereinsleitung.',
  empty_reviewer_snapshot: 'Für diesen Beitrag gibt es gerade niemanden, der ihn prüfen darf. Bitte wende dich an die Vereinsleitung.',
  only_author_as_reviewer: 'Nur du selbst könntest diesen Beitrag prüfen, und das ist nicht erlaubt. Bitte wende dich an die Vereinsleitung.',
}

export function submitErrorMessage(error: unknown): string {
  return (error instanceof ApiRequestError && SUBMIT_MESSAGES[error.code]) || TRY_AGAIN
}

const TEXT_MESSAGES: Record<string, string> = {
  forbidden: 'Du darfst diesen Text nicht ändern.',
  invalid_status: 'Der Text lässt sich nicht mehr ändern, weil sich der Stand inzwischen geändert hat.',
  not_found: 'Diesen Beitrag gibt es nicht mehr.',
  version_not_current: 'Jemand hat den Text inzwischen geändert. Die Vorschau zeigt die neue Fassung. Wenn du jetzt speicherst, ersetzt dein Text sie.',
}

export function textErrorMessage(error: unknown): string {
  return (error instanceof ApiRequestError && TEXT_MESSAGES[error.code]) || TRY_AGAIN
}
