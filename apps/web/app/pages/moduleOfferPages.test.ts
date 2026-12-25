import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')

describe('plan page', () => {
  const page = read('./einstellungen/tarif.vue')

  it('compares the included modules', () => {
    expect(page).toContain('plan.includedModules')
  })

  it('loads the modules together with the plan, so both and the locks always match', () => {
    expect(page).toMatch(/StorageUsageResponseSchema\),\n\s+refreshModules\(\),\n\s+\]\)/)
  })

  it('says why a plan without Social Media cannot be chosen yet', () => {
    expect(page).toContain("error.code === 'module_has_active_publications'")
  })
})

describe('offer page', () => {
  const page = read('./modul-inaktiv.vue')

  it('moves on only when the modules of the club are known, and without trapping the back button', () => {
    expect(page).toContain('loaded.value && isEnabled(module.value)')
    expect(page).toContain('{ replace: true }')
  })

  it('leads into the module when it was opened from a lock', () => {
    expect(page).toContain("resolveSafeRedirect(route.query.von, definition.value?.navigation[0]?.to ?? '/')")
  })
})
