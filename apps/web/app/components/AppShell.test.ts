import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const shell = readFileSync(new URL('./AppShell.vue', import.meta.url), 'utf8')

describe('AppShell', () => {
  it('shows the names of all five areas on a phone instead of cutting them off', () => {
    const nav = shell.slice(shell.indexOf('<nav aria-label="Bereiche"'), shell.indexOf('</nav>'))
    expect(nav).not.toContain('truncate')
    expect(nav).toContain('text-[11px]')
  })
})
