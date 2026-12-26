import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')

// Ohne Seiten-Mount nur im Quelltext festzuhalten, dieselbe Bauart wie PostPreview.test.ts.
describe('scheduling on the post page', () => {
  const page = read('../pages/beitraege/[id].vue')

  it('no longer sends anyone to the assistant', () => {
    expect(page).not.toContain('/assistent')
  })

  it('lets a plan be cancelled even while publishing is switched off', () => {
    const actions = page.slice(page.indexOf('v-if="post.publishing.canChange && !changingTime"'))
    expect(actions).toMatch(/v-if="post\.publishing\.isEnabled"[^>]*@click="changingTime = true"/)
    expect(actions).toMatch(/<ShadcnButton class="min-h-11" variant="outline" :disabled="deciding" @click="cancelSchedule">/)
  })

  it('does not pick a channel that needs a picture', () => {
    const form = read('./PostSchedule.vue')
    expect(form).toContain('filter((channel) => !channel.needsPicture)')
    expect(form).toContain(':disabled="channel.needsPicture"')
  })
})
