import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'

const app = fileURLToPath(new URL('..', import.meta.url))

it('keeps the native shell behind one module', () => {
  const importing = readdirSync(app, { recursive: true, encoding: 'utf8' })
    .filter((file) => /\.(ts|vue)$/.test(file) && !file.endsWith('.test.ts'))
    .filter((file) => /@tauri-apps\/|__TAURI/.test(readFileSync(`${app}/${file}`, 'utf8')))
  expect(importing).toEqual([join('utils', 'nativeApp.ts')])
})
