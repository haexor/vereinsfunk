import type { ScopeModules } from '@vereinsfunk/contracts'
import { describe, expect, it } from 'vitest'
import { moduleRows } from '../utils/clubStructure'
import { modulesOutsidePlan } from './moduleOffer'
import { moduleAvailability, type AnchorScope } from './registry'

// specs/007: ein Modul ohne eingerichteten Dienst kommt in der Oberflaeche nicht vor.

const ORGANIZATION = '00000000-0000-4000-8000-000000000001'
const anchors: AnchorScope[] = [{ scope: 'organization', scopeId: ORGANIZATION, roles: ['organization_owner'] }]

const entries = (unavailable: ScopeModules['unavailable'], blockedBy: 'plan' | null = null): ScopeModules[] => [{
  scope: 'organization', scopeId: ORGANIZATION, name: 'SV Test', departmentId: null, own: null, canEdit: true, unavailable,
  modules: [{ module: 'matchspace', enabled: blockedBy === null, blockedBy }],
}]

describe('a module without its service', () => {
  it('is visible once the service is set up', () => {
    expect(moduleAvailability(entries([]), anchors, 'matchspace').state).toBe('visible')
    expect(moduleRows(entries([])[0]!).map((row) => row.module)).toContain('matchspace')
  })

  it('is neither shown, offered nor switchable without it', () => {
    expect(moduleAvailability(entries(['matchspace']), anchors, 'matchspace').state).toBe('no_access')
    expect(modulesOutsidePlan(entries(['matchspace'], 'plan'))).toEqual([])
    expect(moduleRows(entries(['matchspace'])[0]!).map((row) => row.module)).not.toContain('matchspace')
  })
})
