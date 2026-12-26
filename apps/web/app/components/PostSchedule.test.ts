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
    const actions = page.slice(page.indexOf('v-if="post.publishing.canCancel && !showsTimeForm"'))
    expect(actions).toMatch(/v-if="post\.publishing\.canChange && post\.publishing\.isEnabled"[^>]*@click="changingTime = true"/)
    expect(actions).toMatch(/<ShadcnButton class="min-h-11" variant="outline" :disabled="deciding" @click="cancelSchedule">/)
  })

  it('does not call it giving up while another channel still waits', () => {
    expect(page).toMatch(/const givesUp = computed\(\(\) => hasFailed\.value && !post\.value\?\.publications\.some\(\(item\) => item\.status === 'queued'\)\)/)
    expect(page).toContain("givesUp ? 'Nicht mehr versuchen' : 'Planung aufheben'")
  })

  it('does not send a channel that is no longer offered', () => {
    expect(read('./PostSchedule.vue')).toContain("emit('submit', { socialConnectionIds: offeredChoice.value, scheduledFor })")
  })

  it('keeps "tomorrow" true on a page that stays open overnight', () => {
    expect(read('./PostSchedule.vue')).toContain('useNow({ interval: 60_000 })')
  })

  it('does not pick a channel that needs a picture or a shorter text', () => {
    const form = read('./PostSchedule.vue')
    expect(form).toContain('const isUsable = (channel: Channel) => !channel.needsPicture && !channel.isTextTooLong')
    expect(form).toContain('filter(isUsable)')
    expect(form).toContain(':disabled="!isUsable(channel)"')
  })
})
