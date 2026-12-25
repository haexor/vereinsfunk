import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')

describe('plan page', () => {
  const page = read('./einstellungen/tarif.vue')

  it('compares the included modules', () => {
    expect(page).toContain('plan.includedModules')
  })

  it('reloads the modules after a plan change, so a lock disappears right away', () => {
    expect(page).toContain('Promise.all([reload(), refreshModules()])')
  })

  it('says why a plan without Social Media cannot be chosen yet', () => {
    expect(page).toContain("error.code === 'module_has_active_publications'")
  })
})
