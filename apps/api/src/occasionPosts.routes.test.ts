import type { SupabaseClient } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'
import { ORGANIZATION_ID, USER_ID, signAccessToken, startApp } from './testSupport.js'

const id = (n: number) => `62000000-0000-4000-8000-${String(n).padStart(12, '0')}`
type Row = Record<string, unknown>

function client(tables: Record<string, Row[]>, log: string[]) {
  return {
    from: (name: string) => {
      if (!tables[name]) throw new Error(`unexpected table: ${name}`)
      let data = tables[name]
      const builder: Row = {
        select: () => builder, order: () => builder, not: () => builder,
        eq: (column: string, value: unknown) => { log.push(`${name} ${column}=${String(value)}`); return builder },
        neq: (column: string, value: unknown) => { data = data.filter((row) => row[column] !== value); return builder },
        in: (column: string, values: unknown[]) => { data = data.filter((row) => values.includes(row[column])); return builder },
        or: (filter: string) => { log.push(`${name} or ${filter}`); return builder },
        range: (from: number, to: number) => { data = data.slice(from, to + 1); return builder },
        then: (resolve: (value: unknown) => unknown) => resolve({ data, error: null }),
      }
      return builder
    },
  } as unknown as SupabaseClient
}

async function ask(query: string, readable: Row[]) {
  const log: string[] = []
  const app = await startApp({
    supabaseClients: {
      forUser: () => client({ posts: readable }, log),
      forService: () => client({
        composition_sessions: [{ fixture_id: id(1), club_event_id: null, post_id: id(10) }, { fixture_id: null, club_event_id: id(2), post_id: id(11) }],
        submissions: [{ fixture_id: id(1), club_event_id: null, posts: [{ id: id(10) }, { id: id(12) }] }],
      }, log),
    },
  })
  const response = await app.inject({ method: 'GET', url: `/v1/occasion-posts?${query}`, headers: { authorization: `Bearer ${await signAccessToken(USER_ID)}` } })
  return { response, log }
}
const QUERY = `organizationId=${ORGANIZATION_ID}&occasionIds=${id(1)},${id(2)}`

describe('GET /v1/occasion-posts', () => {
  it('needs a signed-in person and valid ids', async () => {
    const app = await startApp({})
    expect((await app.inject({ method: 'GET', url: `/v1/occasion-posts?${QUERY}` })).statusCode).toBe(401)
    expect((await ask(`organizationId=${ORGANIZATION_ID}&occasionIds=x`, [])).response.statusCode).toBe(400)
    expect((await ask(`organizationId=${ORGANIZATION_ID}&occasionIds=${Array(101).fill(id(1)).join(',')}`, [])).response.statusCode).toBe(400)
  })

  it('names each post once, from the text workshop and from submissions', async () => {
    const { response, log } = await ask(QUERY, [{ id: id(10), status: 'scheduled' }, { id: id(11), status: 'draft_ready' }, { id: id(12), status: 'cancelled' }])
    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual({ items: [{ occasionId: id(1), postId: id(10) }, { occasionId: id(2), postId: id(11) }] })
    for (const table of ['composition_sessions', 'submissions', 'posts']) expect(log).toContain(`${table} organization_id=${ORGANIZATION_ID}`)
  })

  it('says nothing about posts the person may not read', async () => {
    const { response } = await ask(QUERY, [{ id: id(11), status: 'scheduled' }])
    expect(response.json()).toEqual({ items: [{ occasionId: id(2), postId: id(11) }] })
  })
})
