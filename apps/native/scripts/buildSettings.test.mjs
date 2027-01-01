import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildSettings, withBuildConfig } from './buildSettings.mjs'

const environment = {
  NUXT_PUBLIC_API_BASE: 'https://api.verein.example/v',
  NUXT_PUBLIC_SUPABASE_URL: 'https://sb.verein.example',
  NUXT_PUBLIC_SUPABASE_ANON_KEY: 'anon',
  NUXT_PUBLIC_WEB_BASE_URL: 'https://verein.example',
}

test('allows connections to the named services only', () => {
  const { csp } = buildSettings({ ...environment, MATCHSPACE_URL: 'https://spiel.example/x' }).config.app.security
  assert.equal(csp['connect-src'], "'self' ipc: http://ipc.localhost blob: data: https://api.verein.example https://sb.verein.example https://spiel.example")
  assert.equal(csp['script-src'], "'self' 'wasm-unsafe-eval'")
  assert.ok(!Object.values(csp).some((value) => value.includes('*')))
})

test('builds without a server', () => {
  assert.equal(buildSettings(environment).environment.VEREINSFUNK_APP_BUILD, 'true')
})

test('names missing and broken addresses, but no values', () => {
  assert.throws(() => buildSettings({ ...environment, NUXT_PUBLIC_API_BASE: '' }), /NUXT_PUBLIC_API_BASE/)
  assert.throws(() => buildSettings({ ...environment, NUXT_PUBLIC_SUPABASE_URL: 'geheim' }), (error) => error.message.includes('NUXT_PUBLIC_SUPABASE_URL') && !error.message.includes('geheim'))
})

test('every build gets the configuration, also for phones', () => {
  assert.deepEqual(withBuildConfig(['build', '--no-bundle'], 'c'), ['build', '--config', 'c', '--no-bundle'])
  assert.deepEqual(withBuildConfig(['ios', 'build', '--debug'], 'c'), ['ios', 'build', '--config', 'c', '--debug'])
  assert.deepEqual(withBuildConfig(['android', 'build'], 'c'), ['android', 'build', '--config', 'c'])
  assert.deepEqual(withBuildConfig(['--verbose', 'build', '--no-bundle'], 'c'), ['--verbose', 'build', '--config', 'c', '--no-bundle'])
  assert.deepEqual(withBuildConfig(['-v', 'ios', 'build', '--debug'], 'c'), ['-v', 'ios', 'build', '--config', 'c', '--debug'])
  assert.equal(withBuildConfig(['ios', 'init'], 'c'), null)
  assert.equal(withBuildConfig(['dev'], 'c'), null)
})
