import type { SupabaseClient } from '@supabase/supabase-js'
import type { AgentActionProposal, AgentScope } from '@vereinsfunk/contracts'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { describe, expect, it } from 'vitest'
import { AgentProposalExecutionError, executeAgentProposal } from './services/agentProposalExecutors.js'
import { DEPARTMENT_ID, ORGANIZATION_ID, USER_ID, chain } from './testSupport.js'

const CANDIDATE_ID = '26000000-1000-4000-8000-000000000001'

function acceptCandidate(error: { message: string }): Promise<unknown> {
  const service = {
    from: () => ({ select: () => ({ ...chain({ data: [], error: null }) }) }),
    rpc: async () => ({ data: null, error }),
  } as unknown as SupabaseClient
  const proposal = { toolName: 'accept_text_candidate', organizationId: ORGANIZATION_ID, input: { candidateId: CANDIDATE_ID } } as unknown as AgentActionProposal
  const targets = { textCandidateTarget: { organizationId: ORGANIZATION_ID, departmentId: DEPARTMENT_ID, teamId: null, sessionId: CANDIDATE_ID }, scheduleTarget: null, invitationInput: null }
  const scope: AgentScope = { organizationId: ORGANIZATION_ID, departmentId: DEPARTMENT_ID }
  return executeAgentProposal({} as FastifyInstance, { auth: { userId: USER_ID }, id: CANDIDATE_ID } as unknown as FastifyRequest, { client: service, service }, proposal, scope, targets)
}

describe('accept_text_candidate im Assistenten', () => {
  it('meldet einen Beitrag, der gerade veroeffentlicht wird, als Zustandskonflikt', async () => {
    const error = await acceptCandidate({ message: 'invalid_status' }).catch((err: unknown) => err)
    expect(error).toBeInstanceOf(AgentProposalExecutionError)
    expect(error).toMatchObject({ statusCode: 409, errorCode: 'invalid_status' })
  })

  it('reicht andere Datenbankfehler unveraendert weiter', async () => {
    await expect(acceptCandidate({ message: 'connection lost' })).rejects.toEqual({ message: 'connection lost' })
  })
})
