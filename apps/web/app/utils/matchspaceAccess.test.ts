import { describe, expect, it, vi } from 'vitest'
import { createMatchspaceFetch } from './matchspaceAccess'

const access = (token: string, expiresAt: number) => ({ token, expiresAt: new Date(expiresAt).toISOString(), baseUrl: 'https://matchspace.example' })

function setup() {
  let time = 0
  let issued = 0
  const getAccess = vi.fn(async () => access(`t${++issued}`, time + 600_000))
  const fetchFn = vi.fn<typeof fetch>(async () => new Response())
  const client = createMatchspaceFetch(getAccess, fetchFn, () => time)
  const sent = (call: number) => new Headers(fetchFn.mock.calls[call]![1]!.headers)
  return { client, getAccess, sent, pass: (ms: number) => { time += ms } }
}

describe('createMatchspaceFetch', () => {
  it('adds the token and keeps the headers of the caller', async () => {
    const { client, sent } = setup()
    await client.fetch('https://matchspace.example/scenes/s1/a.bin', { headers: { Range: 'bytes=0-9' } })
    expect([sent(0).get('Authorization'), sent(0).get('Range')]).toEqual(['Bearer t1', 'bytes=0-9'])
  })

  it('asks once for requests running together and again shortly before the token runs out', async () => {
    const { client, getAccess, sent, pass } = setup()
    await Promise.all([client.fetch('a'), client.fetch('b')])
    expect(getAccess).toHaveBeenCalledTimes(1)
    pass(541_000)
    await client.fetch('c')
    expect(sent(2).get('Authorization')).toBe('Bearer t2')
  })

  it('asks again after a failed request for a token', async () => {
    const { client, getAccess } = setup()
    getAccess.mockRejectedValueOnce(new Error('offline'))
    await expect(client.fetch('a')).rejects.toThrow('offline')
    await client.fetch('a')
    expect(getAccess).toHaveBeenCalledTimes(2)
  })
})
