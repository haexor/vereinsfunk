import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')

// Ohne Seiten-Mount nur im Quelltext festzuhalten, dieselbe Bauart wie PostSchedule.test.ts.
describe('changing the text on the post page', () => {
  const page = read('../pages/beitraege/[id].vue')

  it('sends the version the person has seen, so nobody overwrites a newer text unnoticed', () => {
    expect(page).toContain('expectedVersionId: post.value!.version!.id')
  })

  it('hides decision and publishing while the text is being changed', () => {
    expect(page).toMatch(/<PostTextForm\s+v-if="showsTextForm"/)
    expect(page).toContain('<template v-else-if="post.decision">')
  })

  it('asks for the text while it is being changed, and keeps the wish of the reviewer', () => {
    expect(page).toContain("{{ hidesSummary ? 'Text bearbeiten' : summary.title }}")
    expect(page).toMatch(/<p v-if="!hidesSummary"[^>]*>\{\{ summary\.text \}\}/)
    expect(page).toContain("const hidesSummary = computed(() => showsTextForm.value && post.value?.status !== 'changes_requested')")
  })

  it('offers a new suggestion only while no person has changed the text', () => {
    expect(page).toMatch(/v-if="post\.canRewrite"[^>]*:to="`\/erstellen\?postId=\$\{post\.id\}`"/s)
  })

  it('opens the post after a suggestion is accepted instead of sending it for approval unseen', () => {
    const create = read('../pages/erstellen.vue')
    expect(create).not.toContain('request-approval')
    expect(create).toContain('await navigateTo(`/beitraege/${accepted.postId}`)')
  })
})
