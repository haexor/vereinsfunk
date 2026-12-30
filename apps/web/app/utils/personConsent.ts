import type { DirectoryPerson, PersonListItem, PersonRecord } from '@vereinsfunk/contracts'
import { DEFAULT_ORGANIZATION_TIMEZONE } from '../composables/useActiveScope'
import { CONSENT_PURPOSE_OPTIONS, PURPOSE_REQUIRED_MESSAGE } from './consentPurposes'

// Plan 061: die Einwilligung einer Person in Worten und als Anfrage an die API, ohne Netz und ohne Vue.

export type PersonConsent = NonNullable<PersonRecord['consent']>
type StoredConsent = NonNullable<PersonConsent['record']>
type Person = Pick<DirectoryPerson, 'id' | 'organizationId' | 'isMinor' | 'email'>
/** paper: neues Formular, change: gespeichertes Formular aendern, request: per E-Mail anfragen. */
export type ConsentAction = 'paper' | 'change' | 'request' | 'resend' | 'revoke'
export type ConsentForm = 'paper' | 'change' | 'request'
export interface ConsentFormValues {
  purposes: string[]
  mediaKinds: string[]
  namingAllowed: boolean
  signedAt: string
  guardianConfirmed: boolean
  recipientEmail: string
  file: File | null
}

export const MEDIA_KIND_OPTIONS = [{ value: 'photo', label: 'Fotos' }, { value: 'video', label: 'Videos' }] as const

const day = (value: string) => new Date(value).toLocaleDateString('de-DE', { timeZone: DEFAULT_ORGANIZATION_TIMEZONE })
const words = new Intl.ListFormat('de')
const labelsOf = (options: readonly { value: string; label: string }[], values: readonly string[] = []) =>
  words.format(options.filter((option) => values.includes(option.value)).map((option) => option.label))

function scopeText({ scopeStructured: scope, signedAt }: StoredConsent): string {
  const purposes = labelsOf(CONSENT_PURPOSE_OPTIONS, scope.purposes)
  const media = labelsOf(MEDIA_KIND_OPTIONS, scope.mediaKinds)
  return [
    purposes && media ? `Gilt für ${purposes}: ${media}, ${scope.namingAllowed ? 'mit' : 'ohne'} Namen.` : null,
    signedAt ? `Unterschrieben am ${day(signedAt)}.` : null,
  ].filter(Boolean).join(' ')
}

function missingText(record: StoredConsent | null, person: Pick<Person, 'isMinor'>, now: Date): string {
  if (record?.validUntil && Date.parse(record.validUntil) <= now.getTime()) return `Die letzte ist am ${day(record.validUntil)} abgelaufen.`
  if (person.isMinor && record?.signerRole === 'self') return 'Bei Minderjährigen zählt nur die Unterschrift der Eltern.'
  if (record?.signerRole === 'guardian' && !record.guardianConfirmed) return 'Bei der letzten ist nicht bestätigt, dass die Eltern unterschrieben haben.'
  return `Fotos bleiben intern, bis die ${person.isMinor ? 'Eltern zugestimmt haben' : 'Person zugestimmt hat'}.`
}

/** Ueberschrift und Satz der Karte: der Stand und woraus er sich ergibt. */
export function consentSummary({ state, record, openRequest }: PersonConsent, person: Pick<Person, 'isMinor'>, now: Date): { title: string; text: string } {
  const asked = openRequest && `eschickt an ${openRequest.recipientEmail} am ${day(openRequest.lastSentAt)}. Der Link gilt bis ${day(openRequest.expiresAt)}.`
  const details = [record && scopeText(record), asked && `Neue Anfrage g${asked}`].filter(Boolean).join(' ')
  switch (state) {
    case 'allowed': return { title: 'Darf gezeigt werden', text: details }
    case 'limited': return { title: 'Darf nur eingeschränkt gezeigt werden', text: details }
    case 'expiring': return { title: record?.validUntil ? `Einwilligung läuft am ${day(record.validUntil)} ab` : 'Läuft bald ab', text: details }
    case 'not_yet_valid': return { title: record ? `Einwilligung gilt ab ${day(record.validFrom)}` : 'Gilt noch nicht', text: details }
    case 'requested': return {
      title: 'Angefragt, noch keine Antwort',
      text: asked ? `G${asked}` : missingText(null, person, now),
    }
    case 'refused': return { title: 'Darf nicht gezeigt werden', text: record?.revokedAt ? `Widerrufen am ${day(record.revokedAt)}.` : 'Die Anfrage wurde abgelehnt.' }
    case 'missing': return { title: 'Einwilligung fehlt', text: missingText(record, person, now) }
  }
}

/**
 * Was zum Stand passt, das Naheliegende zuerst. Geaendert wird nur eine Papiererklaerung, denn dort uebertraegt der
 * Verein selbst, was auf dem Formular steht; neben eine digitale Einwilligung kommt ein eigenes Formular, ebenso
 * wenn noch die Eltern unterschrieben haben und die Person inzwischen erwachsen ist.
 */
export function consentActions(consent: PersonConsent, person: Pick<DirectoryPerson, 'assignments' | 'isMinor'>): ConsentAction[] {
  // Eine Anfrage gehoert der Abteilung der Person; ohne sie lehnt die API ab.
  return actionsOf(consent, person.isMinor)
    .flatMap((action): ConsentAction[] => (action === 'request' && consent.openRequest ? ['resend', 'request'] : [action]))
    .filter((action) => action !== 'request' || person.assignments.length > 0)
}

function actionsOf({ state, record, canManage }: PersonConsent, isMinor: boolean): ConsentAction[] {
  if (!canManage) return []
  const form: ConsentAction = record?.origin === 'paper' && (isMinor || record.signerRole !== 'guardian') ? 'change' : 'paper'
  switch (state) {
    case 'missing':
    case 'refused':
    case 'requested': return ['paper', 'request']
    case 'expiring': return ['paper', 'request', 'revoke']
    case 'limited': return [form, 'request', 'revoke']
    case 'allowed':
    case 'not_yet_valid': return [form, 'revoke']
  }
}

export function startValues(form: ConsentForm, consent: PersonConsent, person: Person): ConsentFormValues {
  // Eine Anfrage soll nicht weniger verlangen, als schon gilt; ein neues Formular traegt seinen eigenen Umfang.
  const known = form === 'change' || (form === 'request' && ['expiring', 'limited'].includes(consent.state)) ? consent.record : null
  const { purposes, mediaKinds, namingAllowed } = known?.scopeStructured ?? {}
  return {
    // Vereinswebsite: die Papierformulare decken sie ab, und Trainingsfotos werden nur damit oeffentlich
    // (Betreiberentscheidung, 2026-11-04). Bei einer Anfrage waehlt die Person selbst.
    purposes: [...(purposes ?? (form === 'request' ? ['social_media'] : ['social_media', 'website']))],
    mediaKinds: [...(mediaKinds ?? ['photo'])],
    namingAllowed: namingAllowed ?? false,
    signedAt: form === 'change' ? known?.signedAt ?? '' : '',
    guardianConfirmed: form === 'change' && (known?.guardianConfirmed ?? false),
    recipientEmail: person.isMinor || consent.openRequest ? '' : person.email ?? '',
    file: null,
  }
}

export function submitProblem(values: ConsentFormValues): string | null {
  if (values.purposes.length === 0) return PURPOSE_REQUIRED_MESSAGE
  return values.mediaKinds.length === 0 ? 'Bitte Fotos, Videos oder beides wählen.' : null
}

const scopeOf = ({ purposes, mediaKinds, namingAllowed }: ConsentFormValues) =>
  ({ purposes, platforms: null, mediaKinds, contexts: null, namingAllowed, departmentIds: null })

/** Neues Formular oder neue Fassung des gespeicherten. Eine neue Fassung behaelt, wonach die Seite nicht fragt, und den Nachweis. */
export function paperRequest(form: 'paper' | 'change', values: ConsentFormValues, person: Person, stored: StoredConsent | null): { path: string; body: FormData | Record<string, unknown> } {
  if (form === 'change' && stored) {
    const signerRole = person.isMinor ? 'guardian' : stored.signerRole ?? 'self'
    return {
      path: `/v1/consents/${stored.id}/supersede`,
      body: {
        scopeStructured: { ...scopeOf(values), ...stored.scopeStructured, purposes: values.purposes, mediaKinds: values.mediaKinds, namingAllowed: values.namingAllowed },
        signedAt: values.signedAt, signerName: stored.signerName ?? undefined, signerRole, guardianConfirmed: signerRole === 'guardian' && values.guardianConfirmed,
      },
    }
  }
  const body = new FormData()
  body.set('organizationId', person.organizationId)
  body.set('directoryPersonId', person.id)
  body.set('scopeStructured', JSON.stringify(scopeOf(values)))
  body.set('signedAt', values.signedAt)
  body.set('signerRole', person.isMinor ? 'guardian' : 'self')
  body.set('guardianConfirmed', String(person.isMinor && values.guardianConfirmed))
  if (values.file) body.set('file', values.file)
  return { path: '/v1/consents', body }
}

export function requestBody(values: ConsentFormValues, person: Person): Record<string, unknown> {
  return {
    organizationId: person.organizationId, directoryPersonId: person.id, recipientEmail: values.recipientEmail,
    recipientRole: person.isMinor ? 'guardian' : 'self', requestedScope: scopeOf(values),
  }
}

const ERRORS: Readonly<Record<string, string>> = {
  forbidden: 'Dafür fehlt dir die Berechtigung. Einwilligungen pflegt die Vereins- oder Abteilungsleitung.',
  guardian_required_for_minor: 'Die Person ist minderjährig. Zustimmen müssen die Eltern.',
  already_superseded: 'Diese Einwilligung wurde inzwischen geändert. Bitte lade die Seite neu.',
  already_revoked: 'Diese Einwilligung wurde inzwischen widerrufen. Bitte lade die Seite neu.',
  request_already_open: 'An diese Adresse ist schon eine Anfrage unterwegs. Bitte lade die Seite neu.',
  request_not_open: 'Diese Anfrage ist nicht mehr offen. Bitte lade die Seite neu.',
  resend_limit_reached: 'Die Anfrage wurde schon fünfmal geschickt. Hinterlege stattdessen ein Formular.',
  person_without_department: 'Per E-Mail geht es erst, wenn die Person zu einer Abteilung gehört.',
  file_too_large: 'Die Datei ist zu groß.',
  invalid_file_type: 'Bitte ein PDF oder ein Foto wählen (JPEG, PNG oder WEBP).',
}
export const consentErrorMessage = (code: string | undefined, fallback: string) => ERRORS[code ?? ''] ?? fallback

/** Ob nach der Person in der bisher geladenen Liste noch jemand offen ist; sonst muss die naechste Seite her. */
export function hasLaterOpenPerson(open: readonly PersonListItem[], personId: string): boolean {
  const at = open.findIndex((item) => item.personId === personId)
  return at >= 0 && open.slice(at + 1).some((item) => item.consent !== 'requested')
}

/** Die naechste Person mit offener Einwilligung, nach dem Ende wieder von vorn. Wer schon gefragt wurde, wartet auf Antwort. */
export function nextOpenPerson(open: readonly PersonListItem[], personId: string): PersonListItem | null {
  const at = open.findIndex((item) => item.personId === personId)
  return [...open.slice(at + 1), ...open.slice(0, Math.max(at, 0))].find((item) => item.consent !== 'requested') ?? null
}
