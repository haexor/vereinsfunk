// Agentenregeln duerfen nur in einem eigenen Pull Request geaendert werden (siehe AGENTS.md), damit
// ein Mensch ihre Wirkung prueft und sie nicht in einer Funktionsaenderung untergehen.
//
// Liest die geaenderten Dateien zeilenweise von stdin:
//   git -c core.quotePath=false diff --name-only --no-renames origin/main...HEAD | node scripts/check-agent-rules-pr.mjs
import { readFileSync } from 'node:fs'

const agentRules = [
  /(^|\/)(AGENTS|CLAUDE|GEMINI)(\.\w+)?\.md$/,
  /^\.(agents|claude|codex|gemini|spaex|specify|review-state|code-checks)\//,
  /^scripts\/check-agent-rules-pr(\.test)?\.mjs$/,
]
// Gehoeren zu beiden Seiten: spaex und Renovate fassen sie an, Funktionsaenderungen ebenso.
const neutral = ['.code-checks.json', '.gitignore', '.github/workflows/agent-rules.yml']

const files = readFileSync(0, 'utf8').split(/\r?\n/).filter((name) => name && !neutral.includes(name))
const rules = files.filter((name) => agentRules.some((pattern) => pattern.test(name)))
const others = files.filter((name) => !rules.includes(name))

if (rules.length > 0 && others.length > 0) {
  console.error('\nAgentenregeln und andere Dateien sind in einem Pull Request gemischt.\n\nAgentenregeln:')
  for (const name of rules) console.error(`  - ${name}`)
  console.error(`\nAndere Dateien: ${others.length}, zum Beispiel ${others[0]}`)
  console.error('\nDie Agentenregeln in einen eigenen Pull Request verschieben.\n')
  process.exit(1)
}

console.log(`Agentenregeln: ${rules.length} Regeldateien, ${others.length} andere Dateien, nicht gemischt`)
