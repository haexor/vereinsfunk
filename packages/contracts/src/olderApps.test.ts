import { describe, expect, it } from 'vitest'
import type { ZodType } from 'zod'
import * as contracts from './index.js'

// specs/011: Installierte Apps sind aelter als die API. Was sie beim Start lesen, darf deshalb neue Felder
// bekommen, ohne dass eine aeltere App daran scheitert (docs/operations/app-release.md).
const READ_AT_START = [
  'AppVersionSchema', 'MembershipScopesSchema', 'PlatformAdminStatusSchema', 'ProfileSchema', 'ScopeModulesSchema', 'OnboardingStateSchema',
  'AssignedApprovalStageSchema',
] as const

/** Pfade aller Objekte, die unbekannte Felder ablehnen. */
function strictObjects(schema: unknown, path: string, seen = new Set<unknown>()): string[] {
  if (typeof schema !== 'object' || schema === null || seen.has(schema)) return []
  seen.add(schema)
  const def = (schema as { _zod?: { def: Record<string, unknown> } })._zod?.def
  if (!def) return Object.entries(schema).flatMap(([key, value]) => strictObjects(value, `${path}.${key}`, seen))
  const isStrict = def.type === 'object' && (def.catchall as { _zod?: { def: { type: string } } } | undefined)?._zod?.def.type === 'never'
  return [...(isStrict ? [path] : []), ...Object.entries(def).flatMap(([key, value]) => strictObjects(value, key === 'shape' ? path : `${path}.${key}`, seen))]
}

describe('responses an installed app reads at its start', () => {
  it.each(READ_AT_START)('%s accepts unknown fields', (name) => {
    expect(contracts[name]).toBeDefined()
    expect(strictObjects(contracts[name], name)).toEqual([])
  })

  it('would notice a strict object at any depth', () => {
    const nested: ZodType = contracts.OnboardingStateSchema.extend({ extra: contracts.StartBrandWebsiteAnalysisRequestSchema.array().nullable() })
    expect(strictObjects(nested, 'nested')).toHaveLength(1)
  })
})
