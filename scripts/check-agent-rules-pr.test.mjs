import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const script = fileURLToPath(new URL('./check-agent-rules-pr.mjs', import.meta.url))
const run = (...files) => spawnSync(process.execPath, [script], { input: files.join('\n'), encoding: 'utf8' })

test('accepts a change without agent rules', () => {
  assert.equal(run('apps/web/app/app.vue', 'docs/agents.md').status, 0)
})

test('accepts a change that only touches agent rules', () => {
  assert.equal(run('AGENTS.md', '.spaex/manifest.json', '.claude/skills/run-web/SKILL.md').status, 0)
})

test('rejects agent rules mixed with other files and names them', () => {
  const result = run('apps/web/AGENTS.md', 'apps/web/app/app.vue')
  assert.equal(result.status, 1)
  assert.match(result.stderr, /apps\/web\/AGENTS\.md/)
})

test('recognises nested rule folders, tool permissions and review instructions', () => {
  for (const rule of ['apps/web/.claude/skills/deploy/SKILL.md', '.mcp.json', '.coderabbit.yaml', '.github/copilot-instructions.md']) {
    assert.equal(run(rule, 'apps/web/app/app.vue').status, 1, rule)
  }
})

test('guards its own workflow but lets action updates touch all workflows', () => {
  assert.equal(run('.github/workflows/agent-rules.yml', 'apps/api/src/index.ts').status, 1)
  assert.equal(run('.github/workflows/agent-rules.yml', '.github/workflows/ci.yml').status, 0)
})

test('lets shared configuration go with either side', () => {
  assert.equal(run('.code-checks.json', '.gitignore', 'AGENTS.md').status, 0)
  assert.equal(run('.code-checks.json', 'apps/api/src/index.ts').status, 0)
})
