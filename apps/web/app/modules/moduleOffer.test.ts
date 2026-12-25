import type { AppModule, ModuleBlockSource, ScopeModules } from '@vereinsfunk/contracts'
import { describe, expect, it } from 'vitest'
import { moduleOffer, modulesOutsidePlan, plansWithModule } from './moduleOffer'

const CLUB = '10000000-0000-4000-8000-000000000001'
const FOOTBALL = '10000000-0000-4000-8000-000000000002'
const U13 = '10000000-0000-4000-8000-000000000003'

function entry(scope: ScopeModules['scope'], name: string, blockedBy: ModuleBlockSource | null, canEdit = false): ScopeModules {
  const ids = { organization: CLUB, department: FOOTBALL, team: U13 }
  return {
    scope, scopeId: ids[scope], name, departmentId: scope === 'organization' ? null : FOOTBALL, own: null, canEdit,
    modules: [{ module: 'social_media', enabled: true, blockedBy: null }, { module: 'playerboard', enabled: blockedBy === null, blockedBy }],
  } as ScopeModules
}
const offer = (entries: ScopeModules[], options: { explained?: ScopeModules | null; canChangePlan?: boolean; module?: AppModule } = {}) => moduleOffer({
  entries, module: options.module ?? 'playerboard', canChangePlan: options.canChangePlan ?? false,
  availability: options.explained === null ? { state: 'no_access', explanation: null } : { state: 'disabled', explanation: options.explained ?? entries.at(-1)! },
})

describe('modulesOutsidePlan', () => {
  it('names only modules the plan of the club leaves out', () => {
    expect(modulesOutsidePlan([entry('organization', 'SV', 'plan')])).toEqual(['playerboard'])
    expect(modulesOutsidePlan([entry('organization', 'SV', 'organization')])).toEqual([])
    expect(modulesOutsidePlan([entry('organization', 'SV', null), entry('team', 'U13', 'team')])).toEqual([])
  })

  it('claims nothing while the modules are unknown', () => {
    expect(modulesOutsidePlan(null)).toEqual([])
  })
})

describe('moduleOffer', () => {
  const unbooked = [entry('organization', 'SV', 'plan'), entry('team', 'U13', 'plan')]

  it('offers the plan to whoever can change it, even without a role in the module', () => {
    expect(offer(unbooked, { canChangePlan: true })).toEqual({ kind: 'plan', canChangePlan: true })
    expect(offer(unbooked, { canChangePlan: true, explained: null })).toEqual({ kind: 'plan', canChangePlan: true })
  })

  it('explains the plan to others who would work with the module', () => {
    expect(offer(unbooked)).toEqual({ kind: 'plan', canChangePlan: false })
  })

  it('does not mention the plan to people without a right in the module', () => {
    expect(offer(unbooked, { explained: null })).toEqual({ kind: 'no_access' })
  })

  it('names the level that switched the module off and whether the person can switch it on there', () => {
    const club = entry('organization', 'SV', null)
    const department = entry('department', 'Fußball', 'department')
    const team = entry('team', 'U13', 'department', true)
    expect(offer([club, department, team])).toEqual({ kind: 'deselected', level: 'department', name: 'Fußball', canEnable: false })
    expect(offer([club, { ...department, canEdit: true }, team])).toEqual({ kind: 'deselected', level: 'department', name: 'Fußball', canEnable: true })
    const own = entry('team', 'U13', 'team', true)
    expect(offer([club, own])).toEqual({ kind: 'deselected', level: 'team', name: 'U13', canEnable: true })
    expect(offer([entry('organization', 'SV', 'organization', true), entry('team', 'U13', 'organization')])).toEqual({ kind: 'deselected', level: 'organization', name: 'SV', canEnable: true })
  })
})

describe('plansWithModule', () => {
  it('lists only plans that include the module', () => {
    const plans = [{ key: 'free', includedModules: ['social_media' as const] }, { key: 'premium', includedModules: ['social_media' as const, 'playerboard' as const] }]
    expect(plansWithModule(plans, 'playerboard').map((plan) => plan.key)).toEqual(['premium'])
  })
})
