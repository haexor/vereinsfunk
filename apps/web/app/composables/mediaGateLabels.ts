import type { MediaGateBlocker } from '@vereinsfunk/contracts'

// Paket 015: Was der Freigabe eines Beitrags entgegensteht (evaluateMediaGate).
export const mediaGateLabels: Record<MediaGateBlocker, string> = {
  scan_pending: 'Medien-Scan nicht abgeschlossen', people_review_pending: 'Foto noch nicht auf Personen geprüft',
  face_pending: 'Gesichter noch nicht entschieden',
  consent_invalid: 'Einwilligung ungültig (widerrufen, abgelaufen oder abgelöst)',
  consent_scope_mismatch: 'Einwilligung deckt diese Verwendung nicht ab',
  derivative_stale: 'Medien-Derivat nicht aktuell', minor_review_required: 'Minderjährigenprüfung fehlt noch',
  original_selected: 'Unbearbeitetes Originalbild ausgewählt', naming_not_allowed: 'Namentliche Nennung nicht erlaubt',
  sensitive_text_data: 'Möglicherweise sensible Angabe im Text',
}
