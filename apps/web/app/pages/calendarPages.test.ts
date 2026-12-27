import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const read = (path: string) => readFileSync(join(import.meta.dirname, '..', path), 'utf8')

describe('Kalender', () => {
  it('zeigt Beitraege nur mit Social Media und nie einen Ladefehler als leeren Monat', () => {
    const page = read('pages/kalender/index.vue')
    expect(page).toContain('useClubCalendar(activeScope, month, withPosts)')
    expect(page.indexOf('v-if="failed" role="alert"')).toBeGreaterThan(0)
    expect(page.indexOf('v-if="failed" role="alert"')).toBeLessThan(page.indexOf('<EmptyState'))
  })

  it('bietet Schreiben und Auswertung nur mit Recht und Modul an', () => {
    const page = read('pages/kalender/[art]/[id].vue')
    expect(page).toContain("target, 'post.create')")
    expect(page).toContain("isModuleEnabled('playerboard')")
    expect(page).toContain('?clubEventId=${id}`')
  })

  it('zaehlt Beitraege aus Einreichung und Textwerkstatt', () => {
    expect(read('utils/occasionPosts.ts')).toContain(".from('composition_sessions').select(column).eq('organization_id', organizationId).not('post_id', 'is', null).in(column, ids)")
  })
})
