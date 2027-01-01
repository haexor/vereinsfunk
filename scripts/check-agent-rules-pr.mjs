// Agentenregeln duerfen nur in einem eigenen Pull Request geaendert werden (siehe AGENTS.md), damit
// ein Mensch ihre Wirkung prueft und sie nicht in einer Funktionsaenderung untergehen.
//
// Liest die geaenderten Dateien zeilenweise von stdin:
//   git -c core.quotePath=false diff --name-only --no-renames origin/main...HEAD | node scripts/check-agent-rules-pr.mjs
import { readFileSync } from 'node:fs'

const agentRules = [
  /(^|\/)(AGENTS|CLAUDE|GEMINI)(\.\w+)?\.md$/,
  /(^|\/)\.(agents|claude|codex|cursor|gemini|spaex|specify|review-state|code-checks)\//,
  /(^|\/)(\.mcp\.json|\.cursorrules|\.coderabbit\.ya?ml|REVIEW\.md)$/,
  /^\.github\/(copilot-instructions\.md$|instructions\/|workflows\/agent-rules\.yml$)/,
  /^scripts\/check-agent-rules-pr(\.test)?\.mjs$/,
]
// Gehoeren zu beiden Seiten: spaex aendert die Konfiguration mit, und Renovate hebt die Actions aller
// Workflows gemeinsam an, auch die in agent-rules.yml.
const neutral = /^(\.code-checks\.json|\.gitignore|\.github\/workflows\/.+)$/

const files = readFileSync(0, 'utf8').split(/\r?\n/).filter(Boolean)
const rules = files.filter((name) => agentRules.some((pattern) => pattern.test(name)))
const others = files.filter((name) => !rules.includes(name) && !neutral.test(name))

if (rules.length > 0 && others.length > 0) {
  console.error('\nAgentenregeln und andere Dateien sind in einem Pull Request gemischt.\n\nAgentenregeln:')
  for (const name of rules) console.error(`  - ${name}`)
  console.error(`\nAndere Dateien: ${others.length}, zum Beispiel ${others[0]}`)
  console.error('\nDie Agentenregeln in einen eigenen Pull Request verschieben.\n')
  process.exit(1)
}

console.log(`Agentenregeln: ${rules.length} Regeldateien, ${others.length} andere Dateien, nicht gemischt`)
