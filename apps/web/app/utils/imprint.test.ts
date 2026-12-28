import type { OrganizationProfile } from '@vereinsfunk/contracts'
import { describe, expect, it } from 'vitest'
import { imprintBody, imprintDraft } from './imprint'

const profile = {
  legalName: 'SV Nord e. V.', legalForm: 'e_v', registerCourt: null, registerNumber: null, street: 'Am Park', houseNumber: '4', postalCode: '12345', city: 'Nordstadt',
  countryCode: 'DE', contactEmail: null, contactPhone: null, websiteUrl: null, foundedYear: 1921, responsiblePersonProfileId: null, imprintPublished: true,
} as OrganizationProfile

describe('imprint', () => {
  it('schickt leere Felder als nicht angegeben zurueck', () => {
    const body = imprintBody({ ...imprintDraft(profile), street: '  ', countryCode: ' de ' })
    expect(body).toMatchObject({ legalName: 'SV Nord e. V.', street: null, registerCourt: null, countryCode: 'DE', foundedYear: 1921, responsiblePersonProfileId: null })
  })

  // Der Schalter speichert die Freigabe allein; "Speichern" darf sie nicht mit einem alten Stand ueberschreiben.
  it('laesst die Freigabe dem Schalter', () => {
    expect(imprintBody(imprintDraft(profile))).not.toHaveProperty('imprintPublished')
  })
})
