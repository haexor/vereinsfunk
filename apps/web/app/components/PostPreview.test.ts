import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')

describe('post preview', () => {
  const preview = read('./PostPreview.vue')

  it('plays music instead of showing it as a broken picture', () => {
    expect(preview).toMatch(/<audio v-else-if="item\.mimeType\?\.startsWith\('audio\/'\)"[^>]*\bcontrols\b/)
  })

  it('tries again when the page delivers a new address', () => {
    expect(preview).toContain('failedUrls.has(item.signedUrl)')
    expect(preview).not.toContain('failedIds')
  })
})

describe('deciding on the post page', () => {
  it('reloads when someone else was faster or the state has changed', () => {
    const page = read('../pages/beitraege/[id].vue')
    const conflict = page.slice(page.indexOf('[403, 409].includes(error.statusCode)'))
    expect(conflict.slice(0, conflict.indexOf('} else {'))).toContain('await reload()')
  })
})
