// Startet die Tauri-CLI mit den Variablen und der CSP des Builds -- als Node-Skript, damit es auch unter Windows laeuft.
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildSettings } from './buildSettings.mjs'

const [command, ...rest] = process.argv.slice(2)
const cli = createRequire(import.meta.url).resolve('@tauri-apps/cli/tauri.js')
const cwd = fileURLToPath(new URL('..', import.meta.url))

function run(parameters, env = process.env) {
  return spawnSync(process.execPath, [cli, ...parameters], { cwd, env, stdio: 'inherit' }).status ?? 1
}

if (command !== 'build') {
  process.exitCode = run(process.argv.slice(2), { ...process.env, VEREINSFUNK_APP_BUILD: 'true' })
} else {
  const { environment, config } = buildSettings(process.env)
  const directory = mkdtempSync(join(tmpdir(), 'vereinsfunk-app-'))
  const file = join(directory, 'tauri.build.json')
  writeFileSync(file, JSON.stringify(config))
  try {
    process.exitCode = run([command, '--config', file, ...rest], environment)
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
}
