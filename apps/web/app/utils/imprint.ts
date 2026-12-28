import type { OrganizationProfile } from '@vereinsfunk/contracts'
import { optionalNumber } from './numberInput'

export const LEGAL_FORMS: { id: NonNullable<OrganizationProfile['legalForm']>; label: string }[] = [
  { id: 'e_v', label: 'eingetragener Verein (e. V.)' },
  { id: 'gmbh', label: 'GmbH' },
  { id: 'gugmbh', label: 'gemeinnützige UG (haftungsbeschränkt)' },
  { id: 'ggmbh', label: 'gemeinnützige GmbH' },
  { id: 'nicht_eingetragen', label: 'nicht eingetragener Verein' },
  { id: 'sonstige', label: 'Sonstige' },
]

const TEXT_FIELDS = ['legalName', 'registerCourt', 'registerNumber', 'street', 'houseNumber', 'postalCode', 'city', 'contactEmail', 'contactPhone', 'websiteUrl'] as const

export type ImprintDraft = Record<(typeof TEXT_FIELDS)[number], string> & {
  legalForm: '' | NonNullable<OrganizationProfile['legalForm']>
  countryCode: string
  foundedYear: string
  responsiblePersonProfileId: string
}

export function imprintDraft(profile: OrganizationProfile): ImprintDraft {
  return {
    ...Object.fromEntries(TEXT_FIELDS.map((field) => [field, profile[field] ?? ''])) as Record<(typeof TEXT_FIELDS)[number], string>,
    legalForm: profile.legalForm ?? '',
    countryCode: profile.countryCode,
    foundedYear: profile.foundedYear ? String(profile.foundedYear) : '',
    responsiblePersonProfileId: profile.responsiblePersonProfileId ?? '',
  }
}

export function imprintBody(draft: ImprintDraft) {
  return {
    ...Object.fromEntries(TEXT_FIELDS.map((field) => [field, draft[field].trim() || null])),
    legalForm: draft.legalForm || null,
    countryCode: draft.countryCode.trim().toUpperCase(),
    foundedYear: optionalNumber(draft.foundedYear),
    responsiblePersonProfileId: draft.responsiblePersonProfileId || null,
  }
}
