import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const appDirectory = join(import.meta.dirname, '..')

describe('standard app page layout', () => {
  it('provides the shared content frame from the default Nuxt layout', () => {
    const layout = readFileSync(join(appDirectory, 'layouts/default.vue'), 'utf8')

    expect(layout).toContain(
      "route.path === '/bildstil' ? 'max-w-[1800px]' : 'max-w-[1280px]'",
    )
  })

  it('keeps the image-style workshop shrinkable', () => {
    const imageStylePage = readFileSync(join(appDirectory, 'pages/bildstil.vue'), 'utf8')

    expect(imageStylePage).toContain('<section v-else class="card mx-auto max-w-[1200px] overflow-hidden">')
    expect(imageStylePage).toContain('<PhotoImageWorkshop')
  })

  it('defers the authenticated app shell until client session data is available', () => {
    const layout = readFileSync(join(appDirectory, 'layouts/default.vue'), 'utf8')
    const shell = readFileSync(join(appDirectory, 'components/AppShell.vue'), 'utf8')

    expect(layout).toContain('<AppShell')
    expect(shell).toContain('<ClientOnly>')
    expect(shell).toContain('<template #fallback>')
    expect(shell).toContain('Anwendung wird geladen …')
  })

  it('offers the organization itself as a first-class working context and renders page save actions as a FAB', () => {
    const layout = readFileSync(join(appDirectory, 'layouts/default.vue'), 'utf8')
    const scopeSwitcher = readFileSync(join(appDirectory, 'components/ScopeSwitcher.vue'), 'utf8')

    expect(scopeSwitcher).toContain('SelectItem')
    expect(scopeSwitcher).toContain("selectionValue(item.organizationId, 'organization')")
    expect(layout).toContain('<PageSaveFab />')
  })

  it('names the club of every department and team when a person belongs to several clubs', () => {
    const scopeSwitcher = readFileSync(join(appDirectory, 'components/ScopeSwitcher.vue'), 'utf8')

    expect(scopeSwitcher).toContain("{{ department.name }} · {{ kindLabel('Abteilung', item) }}")
    expect(scopeSwitcher).toContain("{{ team.name }} · {{ kindLabel('Mannschaft', item) }}")
    expect(scopeSwitcher).toContain("activeTeam.value ? kindLabel('Mannschaft', props.organization)")
  })

  it.each(['pages/playerboard/analytics.vue', 'pages/playerboard/spiele/[fixtureId].vue'])(
    'keeps the sticky player card of %s inside the area below the top bar',
    (page) => {
      const source = readFileSync(join(appDirectory, page), 'utf8')
      expect(source).toContain('lg:max-h-[calc(100vh-6rem)]')
      expect(source).not.toContain('lg:max-h-[calc(100vh-2rem)]')
    },
  )

  it('takes the sidebar surface from the brand variables, already in the server placeholder', () => {
    const layout = readFileSync(join(appDirectory, 'layouts/default.vue'), 'utf8')
    const shell = readFileSync(join(appDirectory, 'components/AppShell.vue'), 'utf8')
    const fallback = shell.slice(shell.indexOf('<template #fallback>'))

    expect(layout).toContain('surface-class="lg:bg-brand lg:text-on-brand"')
    expect(layout).toContain(':surface-known="brandRemembered"')
    expect(layout).toContain('if (!brandRemembered) await brandReady')
    expect(fallback).toContain('v-if="surfaceKnown"')
    expect(fallback).toContain(':class="surfaceClass"')
  })

  // Safari ab iOS 26 setzt die Farbe der unten festen Leiste hinter seiner Adressleiste fort.
  it('keeps the phone bar at the bottom flat and neutral, only the active area carries the brand', () => {
    const shell = readFileSync(join(appDirectory, 'components/AppShell.vue'), 'utf8')
    const bars = shell.match(/class="fixed inset-x-0 bottom-0[^"]*"/g) ?? []

    expect(bars).toHaveLength(2)
    for (const bar of bars) expect(bar).toMatch(/\bh-16\b.* bg-card /)
    expect(shell).toContain('bg-brand text-on-brand lg:bg-brand-accent lg:text-on-brand-accent')
    expect(readFileSync(join(appDirectory, 'layouts/admin.vue'), 'utf8')).toContain('surface-class="lg:bg-forest lg:text-white"')
  })

  it('reloads the group brand after a save on the brand page', () => {
    expect(readFileSync(join(appDirectory, 'composables/useBrandPageData.ts'), 'utf8')).toContain('refreshBrandRevision()')
    expect(readFileSync(join(appDirectory, 'composables/useBrands.ts'), 'utf8')).toContain('revision.value')
  })
})
