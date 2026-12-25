import { describe, expect, it } from 'vitest'
import { toAgentScopeRequest } from './agentScope'

describe('toAgentScopeRequest', () => {
  it('omits departmentId for an organization-wide agent request', () => {
    expect(toAgentScopeRequest({ organizationId: 'organization-1', departmentId: null, teamId: null })).toEqual({
      organizationId: 'organization-1',
    })
  })

  it('keeps departmentId for a department-scoped agent request', () => {
    expect(toAgentScopeRequest({ organizationId: 'organization-1', departmentId: 'department-1', teamId: null })).toEqual({
      organizationId: 'organization-1',
      departmentId: 'department-1',
    })
  })

  it('names the team for a team-scoped agent request', () => {
    const scope = { organizationId: 'organization-1', departmentId: 'department-1', teamId: 'team-1' }
    expect(toAgentScopeRequest(scope)).toEqual(scope)
  })
})
