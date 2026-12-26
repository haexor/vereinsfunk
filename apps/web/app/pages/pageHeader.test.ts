import { globSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { areaDefinitions } from '../modules/areas'

const APP_DIR = new URL('..', import.meta.url)
const read = (path: string) => readFileSync(new URL(path, APP_DIR), 'utf8')
const template = (path: string) => read(path).slice(read(path).indexOf('\n<template>'))

// Der Titel steht auf jeder Seite an derselben Stelle: Nur PageHeader setzt ihn, nichts steht darueber.
describe('page title', () => {
  const shellPages = globSync('pages/**/*.vue', { cwd: APP_DIR }).map((path) => path.replaceAll('\\', '/'))
    // Eigene Layouts ohne Shell und reine Weiterleitungen.
    .filter((path) => !/definePageMeta\(\{[^)]*(?:layout: '(?:auth|onboarding|blank)'|layout: false|redirect:)/.test(read(path)))

  it('comes from PageHeader on every page of the shell', () => {
    expect(shellPages.length).toBeGreaterThan(30)
    expect(shellPages.filter((path) => template(path).includes('<h1'))).toEqual([])
    const titled = (path: string) => template(path).includes('<PageHeader') || path === 'pages/erstellen.vue'
    expect(shellPages.filter((path) => !titled(path))).toEqual([])
  })

  it('has nothing above it', () => {
    for (const path of [...shellPages, 'components/PostComposer.vue'])
      expect(template(path).split('<PageHeader')[0], path).not.toMatch(/<(?:NuxtLink|button|nav|p)\b|eyebrow/)
    expect(read('components/PageHeader.vue')).not.toContain('eyebrow')
  })

  it('is the name of the menu entry on pages without tabs', () => {
    const single = areaDefinitions.filter((area) => area.key !== 'start').flatMap((area) => area.menu).filter((item) => item.pages.length === 1)
    for (const item of single) {
      const [route] = item.pages
      const path = [`pages${route}.vue`, `pages${route}/index.vue`].find((candidate) => shellPages.includes(candidate))!
      expect(template(path), path).toContain(`title="${item.label}"`)
    }
  })

  it('does not move when the scrollbar appears', () => {
    expect(read('components/AppShell.vue')).toContain('[scrollbar-gutter:stable]')
  })
})
