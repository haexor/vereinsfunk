import { describe, expect, it } from 'vitest'
import { assigned, DEPARTMENT_ID, ORGANIZATION_ID, TEAM_ID, USER_ID, chain, organizationManagerRoleProvider, signAccessToken, startApp } from './testSupport.js'
import type { SupabaseClient } from '@supabase/supabase-js'

const SOURCE_ID = '19000000-2000-4000-8000-000000000011'
const RUN_ID = '19000000-4000-4000-8000-000000000011'
const LOCAL_ID = '19000000-6000-4000-8000-000000000011'
const ARCHIVED_TEAM_ID = '10000000-1200-4000-8000-000000000099'
const ARCHIVED_DEPARTMENT_ID = '10000000-1100-4000-8000-000000000099'

type Row = Record<string, unknown>

// Wendet eq()/is() tatsaechlich an -- chain() ignoriert Filter und koennte einen fehlenden nie zeigen.
function filteringTable(rows: readonly Row[]) {
  let result = [...rows]
  const builder: Row = {
    select: () => builder,
    eq: (column: string, value: unknown) => { result = result.filter((row) => !(column in row) || row[column] === value); return builder },
    is: (column: string, value: unknown) => { result = result.filter((row) => (row[column] ?? null) === value); return builder },
    then: (resolve: (value: { data: unknown; error: unknown }) => unknown) => resolve({ data: result, error: null }),
  }
  return builder
}

async function runSync(input: {
  domain: 'people' | 'teams' | 'fixtures' | 'events'
  mapping: Record<string, string>
  csv: string
  existing?: readonly Row[]
  departmentId?: string | null
  mode?: 'dry_run' | 'apply'
  teams?: readonly Row[]
  departments?: readonly Row[]
  stored?: readonly Row[]
}) {
  const { domain, mode = 'apply', departmentId = DEPARTMENT_ID } = input
  const inserted: Row[] = []
  const assignments: Row[] = []
  const updates: Row[] = []
  const conflictWrites: unknown[] = []
  const fingerprints: unknown[] = []
  const domainTable = { people: 'directory_people', teams: 'teams', fixtures: 'fixtures', events: 'club_events' }[domain]
  const service = {
    // Die Schreib-Funktionen des Personen-Abgleichs werden aufgezeichnet, alles andere ist die Laufsperre.
    rpc: async (name: string, args: Row) => {
      if (name === 'create_source_person') {
        const person = args.person as Row
        inserted.push(person)
        if (args.target_department_id) assignments.push({ department_id: args.target_department_id, team_id: args.target_team_id, source_id: person.source_id })
      } else if (name === 'set_source_assignment') assignments.push({ department_id: args.target_department_id, team_id: args.target_team_id, source_id: args.target_source_id })
      else return { data: [{ result: 'acquired', run_id: RUN_ID }], error: null }
      return { data: null, error: null }
    },
    from: (table: string) => {
      if (table === domainTable) {
        return {
          ...chain({ data: domain === 'people' ? (input.existing ?? []).map(assigned) : input.existing ?? [], error: null }),
          insert: (rows: Row | Row[]) => { inserted.push(...[rows].flat()); return chain({ data: { id: '19000000-3000-4000-8000-000000000001' }, error: null }) },
          update: (patch: Row) => { updates.push(patch); return chain({ data: null, error: null }) },
        }
      }
      if (table === 'teams') return filteringTable(input.teams ?? [])
      if (table === 'departments') return filteringTable(input.departments ?? [{ id: DEPARTMENT_ID, name: 'Fußball', archived_at: null }])
      if (table === 'organizations') return chain({ data: { timezone: 'Europe/Berlin' }, error: null })
      if (table === 'integration_sync_conflicts') {
        return {
          select: () => filteringTable(input.stored ?? []),
          delete: () => {
            const filters: Row = {}
            const builder = {
              eq: (column: string, value: unknown) => { filters[column] = value; return builder },
              neq: (column: string, value: unknown) => { filters[`not_${column}`] = value; return builder },
              then: (resolve: (value: { error: unknown }) => unknown) => { conflictWrites.push({ deleted: filters }); return resolve({ error: null }) },
            }
            return builder
          },
          insert: (rows: Row[]) => (conflictWrites.push('inserted'), fingerprints.push(...rows.map((row) => row.fingerprint)), chain({
            data: rows.map((row, index) => ({ id: `19000000-5000-4000-8000-${String(index).padStart(12, '0')}`, resolution: 'pending', resolved_at: null, created_at: new Date().toISOString(), ...row })),
            error: null,
          })),
        }
      }
      if (table === 'integration_sync_runs') {
        return {
          update: (row: Row) => chain({
            data: { id: RUN_ID, organization_id: ORGANIZATION_ID, source_id: SOURCE_ID, domain, mode, error_class: null, started_at: new Date().toISOString(), ...row }, error: null,
          }),
        }
      }
      if (table === 'integration_sources') return { update: () => chain({ data: null, error: null }) }
      if (table === 'audit_events') return { insert: async () => ({ error: null }) }
      throw new Error(`unexpected table in service test fake: ${table}`)
    },
  } as unknown as SupabaseClient
  const user = {
    from: () => chain({
      data: {
        organization_id: ORGANIZATION_ID, department_id: departmentId, transport: 'file', endpoint_url: null,
        enabled_domains: [domain], field_mapping: input.mapping, loss_threshold_percent: 100, enabled: true,
      },
      error: null,
    }),
  } as unknown as SupabaseClient
  const app = await startApp({ roleProvider: organizationManagerRoleProvider, supabaseClients: { forUser: () => user, forService: () => service } })
  const boundary = '----vereinsfunkSyncConflictBoundary'
  const response = await app.inject({
    method: 'POST', url: `/v1/integration-sources/${SOURCE_ID}/sync`,
    headers: { authorization: `Bearer ${await signAccessToken(USER_ID)}`, 'content-type': `multipart/form-data; boundary=${boundary}` },
    payload: Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="mode"\r\n\r\n${mode}\r\n`
      + `--${boundary}\r\nContent-Disposition: form-data; name="domain"\r\n\r\n${domain}\r\n`
      + `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="import.csv"\r\nContent-Type: text/csv\r\n\r\n${input.csv}\r\n--${boundary}--\r\n`,
    ),
  })
  expect(response.statusCode).toBe(200)
  const body = response.json() as { run: Row; conflicts: Row[] }
  return { ...body, inserted, assignments, updates, conflictWrites, fingerprints }
}

function personRow(overrides: Row = {}): Row {
  return {
    id: LOCAL_ID, first_name: 'Anna', last_name: 'Beck', birth_year: 2010, email: 'anna@example.local', department_id: DEPARTMENT_ID, team_id: null, status: 'active',
    source_id: SOURCE_ID, external_id: 'ext-1', source_updated_at: null, updated_at: '2026-08-01T00:00:00Z', ...overrides,
  }
}

function fixtureRow(overrides: Row = {}): Row {
  return {
    id: LOCAL_ID, external_id: 'ext-1', source_id: SOURCE_ID, team_id: null, is_home: null, own_team_label: null, opponent_name: 'SV Gegner', competition: null,
    kickoff_at: '2099-08-01T18:00:00Z', kickoff_time_confirmed: true, venue_name: null, venue_address: null, status: 'scheduled', home_score: null, away_score: null,
    note: null, source_updated_at: null, updated_at: '2026-08-01T00:00:00Z', ...overrides,
  }
}

function eventRow(overrides: Row = {}): Row {
  return {
    id: LOCAL_ID, external_id: 'ext-1', recurrence_key: null, source_id: SOURCE_ID, title: 'Sommerfest', description: null, category: 'other',
    starts_at: '2099-09-01T14:00:00Z', ends_at: '2099-09-01T16:00:00Z', all_day: false, location_name: null, location_address: null, registration_url: null,
    status: 'scheduled', source_updated_at: null, updated_at: '2026-08-01T00:00:00Z', ...overrides,
  }
}

const personMapping = { Nr: 'externalId', Vorname: 'firstName', Nachname: 'lastName', Jahrgang: 'birthYear', EMail: 'email', Abteilung: 'departmentName', Mannschaft: 'teamName' }
const fixtureMapping = { Nr: 'externalId', Gegner: 'opponentName', Mannschaft: 'teamReference', Anstoss: 'kickoffAt', Status: 'status', Heimtore: 'homeScore' }
const eventMapping = { Nr: 'externalId', Titel: 'title', Beginn: 'startsAt', Ende: 'endsAt' }

describe('Sync: eine beanstandete Zeile steht weiterhin in der Quelle', () => {
  it.each([
    ['an invalid optional field, matched by external id', {}, 'Nr,Vorname,Nachname,Jahrgang,EMail\r\next-1,Anna,Beck,2010,keine-adresse'],
    ['a missing required field, matched by external id', {}, 'Nr,Vorname,Nachname\r\n ext-1 ,,Beck'],
    ['an invalid optional field, matched by name and birth year', { external_id: null }, 'Vorname,Nachname,Jahrgang,EMail\r\nAnna,Beck,2010,keine-adresse'],
    ['an unknown team', {}, 'Nr,Vorname,Nachname,Mannschaft\r\next-1,Anna,Beck,Unbekannt'],
  ])('does not mark a person as left because of %s', async (_case, overrides, csv) => {
    const result = await runSync({ domain: 'people', mapping: personMapping, csv, existing: [personRow(overrides)] })
    expect(result.run).toMatchObject({ retiredCount: 0, conflictCount: 1 })
    expect(result.updates).toEqual([])
  })

  it('still marks a person as left who is missing from the file', async () => {
    const result = await runSync({ domain: 'people', mapping: personMapping, csv: 'Nr,Vorname,Nachname\r\next-2,,Meyer', existing: [personRow()] })
    expect(result.run).toMatchObject({ retiredCount: 1 })
  })

  it('does not cancel a fixture or an event whose row fails validation', async () => {
    const fixture = await runSync({ domain: 'fixtures', mapping: fixtureMapping, csv: 'Nr,Gegner,Status\r\next-1,SV Gegner,verlegt', existing: [fixtureRow()] })
    expect(fixture.run).toMatchObject({ retiredCount: 0, conflictCount: 1 })
    const event = await runSync({ domain: 'events', mapping: { ...eventMapping, Link: 'registrationUrl' }, csv: 'Nr,Titel,Beginn,Link\r\next-1,Sommerfest,2099-09-01T14:00:00Z,kein-link', existing: [eventRow()] })
    expect(event.run).toMatchObject({ retiredCount: 0, conflictCount: 1 })
  })
})

describe('Sync: archivierte Struktur ist kein Ziel', () => {
  const teams = [
    { id: TEAM_ID, name: 'U13', department_id: DEPARTMENT_ID, archived_at: null },
    { id: ARCHIVED_TEAM_ID, name: 'U13', department_id: DEPARTMENT_ID, archived_at: '2026-01-01T00:00:00Z' },
  ]

  it('assigns people and fixtures to the active team of the same name', async () => {
    const people = await runSync({ domain: 'people', mapping: personMapping, csv: 'Nr,Vorname,Nachname,Abteilung,Mannschaft\r\next-1,Anna,Beck,Fußball,U13', teams })
    expect(people.assignments).toEqual([expect.objectContaining({ team_id: TEAM_ID, source_id: SOURCE_ID })])
    const fixtures = await runSync({ domain: 'fixtures', mapping: fixtureMapping, csv: 'Nr,Gegner,Mannschaft\r\next-1,SV Gegner,U13', teams })
    expect(fixtures.inserted).toEqual([expect.objectContaining({ team_id: TEAM_ID })])
  })

  it('reports a reference to an archived department of an organization-wide source as a conflict', async () => {
    const departments = [{ id: ARCHIVED_DEPARTMENT_ID, name: 'Schach', archived_at: '2026-01-01T00:00:00Z' }]
    const people = await runSync({ domain: 'people', mapping: personMapping, departmentId: null, departments, csv: 'Nr,Vorname,Nachname,Abteilung\r\next-1,Anna,Beck,Schach' })
    expect(people.conflicts).toEqual([expect.objectContaining({ kind: 'unknown_structure' })])
    const teamResult = await runSync({ domain: 'teams', mapping: { Name: 'name', Abteilung: 'departmentName' }, departmentId: null, departments, csv: 'Name,Abteilung\r\nErste,Schach' })
    expect(teamResult.conflicts).toEqual([expect.objectContaining({ kind: 'unknown_structure' })])
  })
})

describe('Personen-Sync: abteilungsgebundene Quelle ohne Abteilungsspalte', () => {
  const teams = [{ id: TEAM_ID, name: 'U13', department_id: DEPARTMENT_ID, archived_at: null }]

  it('resolves the team inside the department of the source', async () => {
    const result = await runSync({ domain: 'people', mapping: personMapping, csv: 'Nr,Vorname,Nachname,Mannschaft\r\next-1,Anna,Beck,U13', teams })
    expect(result.conflicts).toEqual([])
    expect(result.assignments).toEqual([expect.objectContaining({ department_id: DEPARTMENT_ID, team_id: TEAM_ID, source_id: SOURCE_ID })])
  })

  it('keeps reporting the team of an organization-wide source, where the department stays open', async () => {
    const result = await runSync({ domain: 'people', mapping: personMapping, departmentId: null, csv: 'Nr,Vorname,Nachname,Mannschaft\r\next-1,Anna,Beck,U13', teams })
    expect(result.conflicts).toEqual([expect.objectContaining({ kind: 'unknown_structure' })])
  })
})

describe('Spiele-Sync: nicht schreibbare Zeilen', () => {
  // Jeder Abruf beginnt mit einer Vorschau; ohne Abgleich stuende dieselbe Frage mehrfach da.
  const mapping = { Vorname: 'firstName', Nachname: 'lastName', Abteilung: 'departmentName' }
  const asking = 'Vorname,Nachname,Abteilung\nMax,Muster,Schach'

  it('lets a preview add only the questions that are not open yet, and remove none', async () => {
    const first = await runSync({ domain: 'people', mode: 'dry_run', mapping, csv: asking })
    expect(first.conflictWrites).toEqual(['inserted'])
    const fingerprint = first.fingerprints[0]
    const again = await runSync({ domain: 'people', mode: 'dry_run', mapping, csv: asking, stored: [{ fingerprint, resolution: 'pending' }] })
    expect(again.conflictWrites).toEqual([])
  })

  // Erst speichern, dann aufraeumen: schlaegt das Speichern fehl, bleiben die alten Fragen.
  it('replaces the pending questions of this source and domain when the run is applied', async () => {
    const replaced = { deleted: { source_id: SOURCE_ID, domain: 'people', resolution: 'pending', not_sync_run_id: RUN_ID } }
    const open = await runSync({ domain: 'people', mapping, csv: asking })
    expect(open.conflictWrites).toEqual(['inserted', replaced])
    const clean = await runSync({ domain: 'people', mapping, csv: 'Vorname,Nachname,Abteilung\nMax,Muster,Fußball' })
    expect(clean.conflictWrites).toEqual([replaced])
  })

  it.each(['dry_run', 'apply'] as const)('reports a new fixture played without both scores and writes the other rows (%s)', async (mode) => {
    const result = await runSync({ domain: 'fixtures', mapping: fixtureMapping, mode, csv: 'Nr,Gegner,Status,Heimtore\r\next-1,SV Gegner,played,2\r\next-2,TSV Nord,scheduled,' })
    expect(result.run).toMatchObject({ createdCount: 1, conflictCount: 1 })
    expect(result.conflicts).toEqual([expect.objectContaining({ kind: 'invalid_record', field: 'status', externalId: 'ext-1' })])
    expect(result.inserted.map((row) => row.external_id)).toEqual(mode === 'apply' ? ['ext-2'] : [])
  })

  it.each(['dry_run', 'apply'] as const)('reports a kickoff it cannot read, for a new and for an existing fixture (%s)', async (mode) => {
    const result = await runSync({
      domain: 'fixtures', mapping: fixtureMapping, mode, existing: [fixtureRow()],
      csv: 'Nr,Gegner,Anstoss\r\next-1,SV Gegner,15.03.2099 14:00\r\next-2,TSV Nord,15.03.2099 14:00',
    })
    expect(result.run).toMatchObject({ createdCount: 0, updatedCount: 0, retiredCount: 0 })
    expect(result.conflicts).toEqual([
      expect.objectContaining({ kind: 'invalid_record', field: 'kickoffAt', externalId: 'ext-2' }),
      expect.objectContaining({ kind: 'invalid_record', field: 'kickoffAt', externalId: 'ext-1', localId: LOCAL_ID }),
    ])
    expect([...result.inserted, ...result.updates]).toEqual([])
  })

  it('accepts a played status when the missing score is already stored', async () => {
    const result = await runSync({
      domain: 'fixtures', mapping: fixtureMapping, existing: [fixtureRow({ away_score: 1 })], csv: 'Nr,Gegner,Status,Heimtore\r\next-1,SV Gegner,played,2',
    })
    expect(result.conflicts).toEqual([])
    expect(result.updates).toEqual([expect.objectContaining({ status: 'played', home_score: 2 })])
  })
})

describe('Veranstaltungs-Sync: Ende vor Beginn', () => {
  it('reports a new event that ends before it starts and writes the other rows', async () => {
    const result = await runSync({
      domain: 'events', mapping: eventMapping,
      csv: 'Nr,Titel,Beginn,Ende\r\next-1,Sommerfest,2099-09-01T16:00:00Z,2099-09-01T14:00:00Z\r\next-2,Turnier,2099-09-02T10:00:00Z,2099-09-02T12:00:00Z',
    })
    expect(result.run).toMatchObject({ createdCount: 1 })
    expect(result.conflicts).toEqual([expect.objectContaining({ kind: 'invalid_record', field: 'endsAt', externalId: 'ext-1' })])
    expect(result.inserted.map((row) => row.external_id)).toEqual(['ext-2'])
  })

  it('compares a moved start with the stored end when the source does not deliver one', async () => {
    const result = await runSync({
      domain: 'events', mapping: eventMapping, existing: [eventRow()], csv: 'Nr,Titel,Beginn\r\next-1,Sommerfest,2099-09-01T18:00:00Z',
    })
    expect(result.run).toMatchObject({ updatedCount: 0, retiredCount: 0 })
    expect(result.conflicts).toEqual([expect.objectContaining({ kind: 'invalid_record', field: 'endsAt', localId: LOCAL_ID })])
    expect(result.updates).toEqual([])
  })
})
