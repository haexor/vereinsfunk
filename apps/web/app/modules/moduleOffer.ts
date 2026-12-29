import type { AppModule, ScopeLevel, ScopeModules } from '@vereinsfunk/contracts'
import type { ModuleAvailability } from './registry'

// Plan 059, PR 5: was eine Person ueber ein Modul erfaehrt, das hier nicht laeuft -- ohne Netz und ohne Vue.

/** Module ohne eingerichteten Dienst: nirgends zeigen und nirgends anbieten. */
export function unavailableModules(entries: readonly ScopeModules[] | null): AppModule[] {
  return entries?.flatMap((entry) => entry.unavailable ?? []) ?? []
}

/** Module, die der Tarif des Vereins nicht enthaelt; leer, solange die Modulliste unbekannt ist. */
export function modulesOutsidePlan(entries: readonly ScopeModules[] | null): AppModule[] {
  const organization = entries?.find((entry) => entry.scope === 'organization')
  const unavailable = unavailableModules(entries)
  return organization?.modules.filter((state) => state.blockedBy === 'plan' && !unavailable.includes(state.module)).map((state) => state.module) ?? []
}

export type ModuleOffer =
  | { kind: 'plan'; canChangePlan: boolean }
  | { kind: 'no_access' }
  // Ebene, auf der das Modul abgeschaltet ist, und ob die Person es dort einschalten darf.
  | { kind: 'deselected'; level: ScopeLevel | null; name: string | null; canEnable: boolean }

export function moduleOffer({ entries, availability, module, canChangePlan }: {
  entries: readonly ScopeModules[] | null
  availability: { state: ModuleAvailability; explanation: ScopeModules | null }
  module: AppModule
  canChangePlan: boolean
}): ModuleOffer {
  const outsidePlan = modulesOutsidePlan(entries).includes(module)
  // Wer den Tarif verwaltet, bekommt das Angebot auch ohne eigene Rolle im Modul.
  if (outsidePlan && canChangePlan) return { kind: 'plan', canChangePlan }
  if (availability.state === 'no_access') return { kind: 'no_access' }
  if (outsidePlan) return { kind: 'plan', canChangePlan }

  const affected = availability.explanation
  const blockedBy = affected?.modules.find((state) => state.module === module)?.blockedBy ?? null
  const level = blockedBy === 'plan' ? null : blockedBy
  const blocking = level === affected?.scope
    ? affected
    : entries?.find((entry) => entry.scope === level && (level === 'organization' || entry.scopeId === affected?.departmentId))
  return { kind: 'deselected', level, name: blocking?.name ?? null, canEnable: blocking?.canEdit ?? false }
}

/** Tarife, die das Modul enthalten. */
export function plansWithModule<T extends { includedModules: readonly AppModule[] }>(plans: readonly T[], module: AppModule): T[] {
  return plans.filter((plan) => plan.includedModules.includes(module))
}
