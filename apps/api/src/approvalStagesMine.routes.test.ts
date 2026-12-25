import { describe, expect, it } from 'vitest'
import { DEPARTMENT_ID, ORGANIZATION_ID, USER_ID, chain, signAccessToken, startApp } from './testSupport.js'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { SupabaseClientFactory } from './app.js'

const STAGE_ID = '10000000-5000-4000-8000-000000000001'

describe('GET /v1/approval-stages/mine', () => {
  it('keeps stalled stages in the list waiting for the caller and flags them overdue', async () => {
    // Eine Frist darf weder zustimmen noch blockieren (Plan 011). mark_stalled_approval_stages()
    // setzt eine ueberfaellige Stufe auf 'stalled' -- ein Filter nur auf 'open' haette sie aus genau
    // der Liste entfernt, in der die zustaendige Person sie noch entscheiden soll.
    const statusFilters: unknown[][] = []
    const stageRow = {
      id: STAGE_ID, position: 1, scope: 'department', label: 'Abteilung', mode: 'named', minimum_approvals: 1, is_minor_stage: false,
      status: 'stalled', reviewer_snapshot: [{ userId: USER_ID }], deadline_at: new Date(Date.now() - 3_600_000).toISOString(),
    }
    const clients: SupabaseClientFactory = {
      forUser: () =>
        ({
          from: (table: string) => {
            if (table !== 'approval_stages') throw new Error(`unexpected table in test fake: ${table}`)
            const builder: Record<string, unknown> = {
              select: () => builder,
              eq: () => builder,
              in: (column: string, values: unknown[]) => {
                if (column === 'status') statusFilters.push(values)
                return builder
              },
              order: () => builder,
              range: () => builder,
              then: (resolve: (value: { data: unknown; error: unknown }) => unknown) => resolve({ data: [stageRow], error: null }),
            }
            return builder
          },
        }) as unknown as SupabaseClient,
      forService: () => ({ from: () => { throw new Error('forService should not be used') } }) as unknown as SupabaseClient,
    }
    const app = await startApp({ supabaseClients: clients })
    const token = await signAccessToken(USER_ID)
    const response = await app.inject({
      method: 'GET',
      url: `/v1/approval-stages/mine?organizationId=${ORGANIZATION_ID}`,
      headers: { authorization: `Bearer ${token}` },
    })
    expect(response.statusCode).toBe(200)
    expect(statusFilters).toEqual([['open', 'stalled']])
    expect(response.json()).toMatchObject([{ id: STAGE_ID, status: 'stalled', isOverdue: true }])
  })

  it('reports the media gate blockers to a reviewer whose own RLS hides the media tables', async () => {
    // Regression (gefunden im Code-Review zu Paket 002): die Blocker wurden ueber den Nutzer-Client
    // geladen. post_media/media_derivatives/consent_records verlangen per RLS is_organization_member,
    // directory_people zusaetzlich 'directory.read' -- eine reine Abteilungs-'approver'-Rolle erfuellt
    // beides nicht und bekam eine leere Blockerliste, die wie "nichts zu beanstanden" aussieht. Der
    // forUser-Fake unten wirft fuer genau diese Tabellen: die Stufenliste selbst darf er bedienen, die
    // Medienauflösung nicht.
    const STAGE_POST_ID = '11000000-2000-4000-8000-000000000001'
    const STAGE_POST_VERSION_ID = '11000000-3000-4000-8000-000000000001'
    const stageRow = {
      id: STAGE_ID, position: 1, scope: 'department', label: 'Abteilung', mode: 'named', minimum_approvals: 1, is_minor_stage: false,
      status: 'open', reviewer_snapshot: [{ userId: USER_ID }], deadline_at: null, approval_request_id: '11000000-4000-4000-8000-000000000001',
    }
    const clients: SupabaseClientFactory = {
      forUser: () =>
        ({
          from: (table: string) => {
            if (table === 'approval_stages') return chain({ data: [stageRow], error: null })
            if (table === 'approval_requests') return chain({ data: [{ id: '11000000-4000-4000-8000-000000000001', post_id: STAGE_POST_ID, post_version_id: STAGE_POST_VERSION_ID }], error: null })
            if (table === 'posts') return chain({ data: [{ id: STAGE_POST_ID, department_id: DEPARTMENT_ID, team_id: null }], error: null })
            if (table === 'post_versions') return chain({ data: [{ id: STAGE_POST_VERSION_ID, title: 'Heimsieg' }], error: null })
            if (table === 'policy_settings') return chain({ data: [], error: null })
            throw new Error(`the media gate must not read ${table} through the user client`)
          },
        }) as unknown as SupabaseClient,
      forService: () =>
        ({
          from: (table: string) => {
            if (table === 'post_versions') return chain({ data: { title: '', caption: 'Hallo Welt' }, error: null })
            if (table === 'post_media') return chain({ data: [{ media_derivative_id: '11000000-6000-4000-8000-000000000001' }], error: null })
            if (table === 'media_derivatives') return chain({ data: [{ id: '11000000-6000-4000-8000-000000000001', media_asset_id: '11000000-6100-4000-8000-000000000001', status: 'ready' }], error: null })
            if (table === 'media_assets') return chain({ data: [{ id: '11000000-6100-4000-8000-000000000001', mime_type: 'image/png', scan_status: 'pending', people_reviewed_at: '2026-08-01T00:00:00+00:00' }], error: null })
            if (table === 'face_regions') return chain({ data: [], error: null })
            if (table === 'approval_decisions' || table === 'policy_settings') return chain({ data: [], error: null })
            if (table === 'organization_subscriptions') return chain({ data: null, error: null })
            throw new Error(`unexpected table in service fake: ${table}`)
          },
        }) as unknown as SupabaseClient,
    }
    const app = await startApp({ supabaseClients: clients })
    const token = await signAccessToken(USER_ID)
    const response = await app.inject({
      method: 'GET',
      url: `/v1/approval-stages/mine?organizationId=${ORGANIZATION_ID}`,
      headers: { authorization: `Bearer ${token}` },
    })
    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject([{ id: STAGE_ID, mediaGateBlockers: ['scan_pending'] }])
    // Fuer die Aufgabenliste der Startseite: worum es geht und zu welcher Gruppe es gehoert.
    expect(response.json()[0].post).toEqual({ id: STAGE_POST_ID, title: 'Heimsieg', departmentId: DEPARTMENT_ID, teamId: null })
  })

  it('reports the media gate blockers of an organization-level post without a department', async () => {
    // Regression: posts.department_id ist seit Migration 2026082504 nullable (null = Vereinsebene).
    // Die Blocker-Berechnung brach bei fehlender Abteilung mit einer leeren Liste ab -- ein
    // Vereinsbeitrag zeigte dem Freigebenden "keine Einwaende", obwohl sein Medium blockiert.
    const STAGE_POST_ID = '11000000-2000-4000-8000-000000000002'
    const STAGE_POST_VERSION_ID = '11000000-3000-4000-8000-000000000002'
    const APPROVAL_REQUEST_ROW_ID = '11000000-4000-4000-8000-000000000002'
    const stageRow = {
      id: STAGE_ID, position: 1, scope: 'organization', label: 'Verein', mode: 'named', minimum_approvals: 1, is_minor_stage: false,
      status: 'open', reviewer_snapshot: [{ userId: USER_ID }], deadline_at: null, approval_request_id: APPROVAL_REQUEST_ROW_ID,
    }
    const clients: SupabaseClientFactory = {
      forUser: () =>
        ({
          from: (table: string) => {
            if (table === 'approval_stages') return chain({ data: [stageRow], error: null })
            if (table === 'approval_requests') return chain({ data: [{ id: APPROVAL_REQUEST_ROW_ID, post_id: STAGE_POST_ID, post_version_id: STAGE_POST_VERSION_ID }], error: null })
            if (table === 'posts') return chain({ data: [{ id: STAGE_POST_ID, department_id: null, team_id: null }], error: null })
            if (table === 'post_versions') return chain({ data: [{ id: STAGE_POST_VERSION_ID, title: 'Heimsieg' }], error: null })
            if (table === 'policy_settings') return chain({ data: [], error: null })
            throw new Error(`the media gate must not read ${table} through the user client`)
          },
        }) as unknown as SupabaseClient,
      forService: () =>
        ({
          from: (table: string) => {
            if (table === 'post_versions') return chain({ data: { title: '', caption: 'Hallo Welt' }, error: null })
            if (table === 'post_media') return chain({ data: [{ media_derivative_id: '11000000-6000-4000-8000-000000000002' }], error: null })
            if (table === 'media_derivatives') return chain({ data: [{ id: '11000000-6000-4000-8000-000000000002', media_asset_id: '11000000-6100-4000-8000-000000000002', status: 'ready' }], error: null })
            if (table === 'media_assets') return chain({ data: [{ id: '11000000-6100-4000-8000-000000000002', mime_type: 'image/png', scan_status: 'pending', people_reviewed_at: '2026-08-01T00:00:00+00:00' }], error: null })
            if (table === 'face_regions') return chain({ data: [], error: null })
            if (table === 'approval_decisions' || table === 'policy_settings') return chain({ data: [], error: null })
            if (table === 'organization_subscriptions') return chain({ data: null, error: null })
            throw new Error(`unexpected table in service fake: ${table}`)
          },
        }) as unknown as SupabaseClient,
    }
    const app = await startApp({ supabaseClients: clients })
    const token = await signAccessToken(USER_ID)
    const response = await app.inject({
      method: 'GET',
      url: `/v1/approval-stages/mine?organizationId=${ORGANIZATION_ID}`,
      headers: { authorization: `Bearer ${token}` },
    })
    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject([{ id: STAGE_ID, mediaGateBlockers: ['scan_pending'] }])
    expect(response.json()[0].post).toEqual({ id: STAGE_POST_ID, title: 'Heimsieg', departmentId: null, teamId: null })
  })

  describe('leaves out stages the caller cannot decide', () => {
    const POST_ID = '12000000-2000-4000-8000-000000000001'
    const VERSION_ID = '12000000-3000-4000-8000-000000000001'
    const REQUEST_ID = '12000000-4000-4000-8000-000000000001'
    const INNER_STAGE_ID = '12000000-5000-4000-8000-000000000001'
    const DEPARTMENT_MODULES = { scope: 'department', department_id: DEPARTMENT_ID, team_id: null, enabled_modules: ['playerboard'] }

    it.each([
      ['an open stage', {}, 1],
      ['a stage they already decided', { decisions: [STAGE_ID] }, 0],
      ['an invalidated request', { request: { invalidated_at: '2026-08-01T00:00:00Z' } }, 0],
      ['their own post', { author: USER_ID }, 0],
      ['their own post when self approval is allowed', { author: USER_ID, request: { self_approval_allowed: true } }, 1],
      ['a request they decided at an earlier stage', { decisions: [INNER_STAGE_ID] }, 0],
      ['an earlier decision when one person may review several stages', { decisions: [INNER_STAGE_ID], request: { allow_same_reviewer_across_stages: true } }, 1],
      ['a department without Social Media', { modules: [DEPARTMENT_MODULES] }, 0],
    ] as [string, { decisions?: string[]; request?: object; author?: string; modules?: object[] }, number][])('%s', async (_label, state, count) => {
      const stage = {
        id: STAGE_ID, position: 2, scope: 'department', label: 'Abteilung', mode: 'named', minimum_approvals: 2, is_minor_stage: false,
        status: 'open', reviewer_snapshot: [{ userId: USER_ID }], deadline_at: null, approval_request_id: REQUEST_ID,
      }
      const tables = (rows: Record<string, unknown>) => ({ from: (table: string) => chain({ data: table in rows ? rows[table] : [], error: null }) }) as unknown as SupabaseClient
      const clients: SupabaseClientFactory = {
        forUser: () => tables({
          approval_stages: [stage],
          approval_requests: [{ id: REQUEST_ID, post_id: POST_ID, post_version_id: VERSION_ID, invalidated_at: null, self_approval_allowed: false, allow_same_reviewer_across_stages: false, ...state.request }],
          posts: [{ id: POST_ID, department_id: DEPARTMENT_ID, team_id: null }],
          post_versions: [{ id: VERSION_ID, title: 'Heimsieg', created_by_user_id: state.author ?? null }],
        }),
        forService: () => tables({
          post_versions: { title: '', caption: '' },
          organization_subscriptions: null,
          approval_decisions: (state.decisions ?? []).map((id) => ({ id, approval_request_id: REQUEST_ID, approval_stage_id: id })),
          approval_stages: [{ id: STAGE_ID, position: 2 }, { id: INNER_STAGE_ID, position: 1 }],
          policy_settings: state.modules ?? [],
        }),
      }
      const app = await startApp({ supabaseClients: clients })
      const response = await app.inject({
        method: 'GET', url: `/v1/approval-stages/mine?organizationId=${ORGANIZATION_ID}`,
        headers: { authorization: `Bearer ${await signAccessToken(USER_ID)}` },
      })
      expect(response.statusCode).toBe(200)
      expect(response.json()).toHaveLength(count)
    })
  })

  it('requires an organizationId when listing the stages waiting for the caller', async () => {
    // Ohne Organisationsbezug saehe eine Person mit Pruefrollen in mehreren Vereinen die Freigaben
    // aller ihrer Vereine in der Liste eines einzelnen.
    const clients: SupabaseClientFactory = {
      forUser: () => ({ from: () => { throw new Error('the query must be rejected before any table access') } }) as unknown as SupabaseClient,
      forService: () => ({ from: () => { throw new Error('forService should not be used') } }) as unknown as SupabaseClient,
    }
    const app = await startApp({ supabaseClients: clients })
    const token = await signAccessToken(USER_ID)
    const response = await app.inject({ method: 'GET', url: '/v1/approval-stages/mine', headers: { authorization: `Bearer ${token}` } })
    expect(response.statusCode).toBe(400)
    expect(response.json()).toMatchObject({ error: 'invalid_request' })
  })
})
