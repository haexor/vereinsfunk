import { createClient } from '@supabase/supabase-js'
import type { FastifyBaseLogger } from 'fastify'
import { describe, expect, it, vi } from 'vitest'
import { DEPARTMENT_ID, ORGANIZATION_ID, TEAM_ID, USER_ID } from '../testSupport.js'
import { loadWorkspaceOrEmpty } from './agentWorkspace.js'

describe('loadWorkspaceOrEmpty', () => {
  // Mit einem Array als Wert lehnte Postgres die Abfrage ab ("invalid input syntax for type json"),
  // und der Assistent bekam in jedem Bereich einen leeren Arbeitsplatz. Ein Client-Fake zeigt das
  // nicht, deshalb hier der echte Client mit abgefangener Anfrage.
  it('filters open approvals with a JSON value', async () => {
    const urls: URL[] = []
    const client = createClient('http://supabase.example.local', 'anon', {
      global: { fetch: async (input) => { urls.push(new URL(String(input instanceof Request ? input.url : input))); return Response.json([]) } },
    })
    const logger = { warn: vi.fn(), error: vi.fn() }
    await loadWorkspaceOrEmpty(client, { organizationId: ORGANIZATION_ID, departmentId: DEPARTMENT_ID, teamId: TEAM_ID }, USER_ID, logger as unknown as FastifyBaseLogger)

    const approvals = urls.find((url) => url.pathname.endsWith('/approval_stages'))
    expect(approvals?.searchParams.get('reviewer_snapshot')).toBe(`cs.[{"userId":"${USER_ID}"}]`)
    expect(logger.error).not.toHaveBeenCalled()
  })
})
