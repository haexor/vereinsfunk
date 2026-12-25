import { globSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import knownLiterals from './colorLiterals.json'

// DESIGN.md, Abschnitt 2: neue Oberflaeche nutzt Rollen statt Farbwerten. colorLiterals.json haelt
// fest, wie viele Literale jede Datei noch hat. Die Zahlen duerfen nur sinken.
const COLOR_LITERAL = /#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})\b(?=['"\]\s;,)])/gi

const counts = new Map(
  globSync('**/*.vue', { cwd: import.meta.dirname })
    .map((file) => [file.replaceAll('\\', '/'), readFileSync(`${import.meta.dirname}/${file}`, 'utf8').match(COLOR_LITERAL)?.length ?? 0] as const)
    .filter(([, count]) => count > 0),
)
const known: Record<string, number> = knownLiterals

describe('color literals in components', () => {
  it('are not added: use a role from main.css instead', () => {
    expect([...counts].filter(([file, count]) => count > (known[file] ?? 0))).toEqual([])
  })

  it('stay removed: lower the number in colorLiterals.json, or drop the entry at zero', () => {
    const outdated = Object.entries(known)
      .filter(([file, count]) => (counts.get(file) ?? 0) < count)
      .map(([file]) => [file, counts.get(file) ?? 0])
    expect(outdated).toEqual([])
  })
})
