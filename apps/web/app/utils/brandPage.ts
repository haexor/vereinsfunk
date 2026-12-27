import { BRAND_LOCKABLE_FIELDS, type BrandLockableField } from '@vereinsfunk/domain'
import type { BrandLevelOverride } from '../composables/useBrandAssets'
import type { ActiveScopeLevel } from '../composables/useActiveScope'

// Die drei Vorgaben, die die Oberflaeche kennt, und die Felder, die sie in locked_fields schreiben.
export const BRAND_RULES = [
  { key: 'logo', label: 'Logo', fields: ['logoAssetId', 'websiteUrl'] },
  { key: 'colors', label: 'Farben', fields: ['primaryColor', 'accentColor'] },
  { key: 'font', label: 'Schrift', fields: ['displayFontAssetId', 'bodyFontAssetId'] },
] as const
export type BrandRule = (typeof BRAND_RULES)[number]['key']

const ruleFields = (rule: BrandRule): readonly string[] => BRAND_RULES.find((item) => item.key === rule)!.fields

export const isRuleLocked = (lockedFields: readonly string[], rule: BrandRule) =>
  ruleFields(rule).some((field) => lockedFields.includes(field))

export function toggleRule(lockedFields: readonly string[], rule: BrandRule): string[] {
  const others = lockedFields.filter((field) => !ruleFields(rule).includes(field))
  return isRuleLocked(lockedFields, rule) ? others : [...others, ...ruleFields(rule)]
}

/** Felder, die eine Ebene nicht selbst setzen darf: Sperren wirken nur nach unten. */
export function lockedBelow(
  level: ActiveScopeLevel,
  organization: { lockedFields: readonly string[] },
  department: { lockedFields?: readonly string[] } | null,
): Set<string> {
  if (level === 'organization') return new Set()
  return new Set([...organization.lockedFields, ...(level === 'team' ? department?.lockedFields ?? [] : [])])
}

export const hasOwnBrand = (override: Partial<Record<BrandLockableField, string | null>> | null) =>
  BRAND_LOCKABLE_FIELDS.some((field) => Boolean(override?.[field]))

/** Speicherinhalt einer Abteilung oder Mannschaft ohne die gesperrten Felder. */
export function brandBody(level: 'department' | 'team', value: BrandLevelOverride, locked: ReadonlySet<string>) {
  const body: Record<string, unknown> = level === 'department'
    ? { allowTeamOverrides: value.allowTeamOverrides, lockedFields: value.lockedFields }
    : {}
  for (const field of BRAND_LOCKABLE_FIELDS) {
    if (locked.has(field) || (level === 'team' && field === 'websiteUrl')) continue
    body[field] = value[field] ?? null
  }
  return body
}

/** Neu geladener Stand, in dem ungespeicherte Aenderungen stehen bleiben. */
export function keepEdits<T extends object>(saved: T | undefined, draft: T | undefined, fresh: T): T {
  const result = { ...fresh }
  if (!saved || !draft) return result
  for (const key of Object.keys(draft) as (keyof T)[])
    if (JSON.stringify(draft[key]) !== JSON.stringify(saved[key])) result[key] = draft[key]
  return result
}
