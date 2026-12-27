import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const PAGES_DIR = join(import.meta.dirname, '.')

describe('API-client migration', () => {
  for (const page of [
    'marke.vue', 'mitglieder/index.vue', 'mitglieder/neu.vue', 'mitglieder/konto/[id].vue', '../components/PersonAccessCard.vue', '../components/AccessRoleRow.vue', '../components/AccessGrantForm.vue', '../components/OpenInvitation.vue', '../composables/useDataSources.ts',
    'einladung.vue', 'einwilligung/[token].vue', 'einwilligung/widerruf/[token].vue', 'impressum/[organizationId].vue',
    '../composables/useClubAdmin.ts', 'personen/[id].vue', '../components/PersonConsentCard.vue', '../components/PersonDetailsCard.vue', 'einstellungen/index.vue',
    'beitraege/index.vue', 'auswertung.vue',
  ]) {
    it(`${page} delegates browser requests to useApiClient`, () => {
      const source = readFileSync(join(PAGES_DIR, page), 'utf8')

      expect(source).toContain('useApiClient()')
      expect(source).not.toContain('useAuthHeader()')
      expect(source).not.toContain('config.public.apiBase')
      expect(source).not.toContain('$fetch')
    })
  }

  for (const page of ['einladung.vue', '../components/PersonConsentCard.vue', '../components/AccessGrantForm.vue', 'einstellungen/impressum.vue', 'einstellungen/datenquellen/[id].vue', '../components/PostComposer.vue']) {
    it(`${page} reads API error codes from ApiRequestError`, () => {
      const source = readFileSync(join(PAGES_DIR, page), 'utf8')

      expect(source).toContain('instanceof ApiRequestError')
      expect(source).not.toContain('data?.error')
    })
  }
})
