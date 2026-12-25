import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT = join(import.meta.dirname, '../../..')
const read = (path: string) => readFileSync(join(ROOT, path), 'utf8')

describe('docker-compose.yml', () => {
  // Beide wenden beim Start Migrationen an und brechen ohne DATABASE_URL ab.
  it.each(['api', 'worker'])('passes DATABASE_URL to %s', (service) => {
    const block = read('docker-compose.yml').split(/^ {2}(?=[\w-]+:$)/m).find((part) => part.startsWith(`${service}:`))
    expect(block).toMatch(/^ {6}DATABASE_URL: \S/m)
  })
})

describe('images.yml', () => {
  const workflow = read('.github/workflows/images.yml')

  it('never runs two image builds of a branch side by side and never stops one halfway', () => {
    expect(workflow).toMatch(/^concurrency:\n {2}group: images-\$\{\{ github\.ref \}\}\n {2}cancel-in-progress: false$/m)
  })

  it('checks migrations against the last published images before building', () => {
    expect(workflow).toContain('MIGRATION_CHECK_BASE_REF="$published" node scripts/check-migration-timestamps.mjs')
    expect(workflow).toContain('MIGRATION_CHECK_BASE_REF="$BEFORE" node scripts/check-migration-timestamps.mjs')
    expect(workflow).toMatch(/^ {2}build:\n {4}needs: check-migrations$/m)
  })
})
