import { describe, expect, it } from 'vitest'
import { ORGANIZATION_ID, USER_ID, chain, organizationManagerRoleProvider, signAccessToken, startApp } from './testSupport.js'
import type { SupabaseClient } from '@supabase/supabase-js'

const ASSET_ID = '10000000-9000-4000-8000-000000000005'
const PATH_PREFIX = `organizations/${ORGANIZATION_ID}/brand/organization`
const LOGO_ROW = {
  object_path: `${PATH_PREFIX}/logo_primary-abc.svg`,
  source_object_path: null,
  raster_derivative_paths: { 256: `${PATH_PREFIX}/logo_primary-abc-256.png` },
}

async function deleteAsset(options: { deletedRow: Record<string, unknown> | null; removeError?: { message: string } }) {
  const audited: unknown[] = []
  const removed: Record<string, string[]> = {}
  let rpcCall: unknown
  const app = await startApp({
    roleProvider: organizationManagerRoleProvider,
    supabaseClients: {
      forUser: () => ({
        from: () => chain({ data: { organization_id: ORGANIZATION_ID, department_id: null, team_id: null, status: 'ready' }, error: null }),
      }) as unknown as SupabaseClient,
      forService: () => ({
        rpc: async (name: string, args: unknown) => {
          rpcCall = { name, args }
          return { data: ASSET_ID, error: null }
        },
        from: (table: string) => {
          if (table === 'audit_events') return { insert: async (row: { action: unknown }) => { audited.push(row.action); return { error: null } } }
          if (table === 'brand_assets') return chain({ data: options.deletedRow, error: null })
          throw new Error(`unexpected table in service fake: ${table}`)
        },
        storage: {
          from: (bucket: string) => ({
            remove: async (paths: string[]) => { removed[bucket] = paths; return { data: null, error: options.removeError ?? null } },
          }),
        },
      }) as unknown as SupabaseClient,
    },
  })
  const response = await app.inject({
    method: 'DELETE', url: `/v1/brand/assets/${ASSET_ID}`, headers: { authorization: `Bearer ${await signAccessToken(USER_ID)}` },
  })
  return { response, audited, removed, rpcCall }
}

describe('DELETE /v1/brand/assets/:id -- stored files', () => {
  it('soft-deletes the asset, audits it and removes the file with its raster versions', async () => {
    const { response, audited, removed, rpcCall } = await deleteAsset({ deletedRow: LOGO_ROW })
    expect(response.statusCode).toBe(204)
    expect(rpcCall).toEqual({ name: 'delete_brand_asset_if_unused', args: { target_asset_id: ASSET_ID } })
    expect(audited).toEqual(['brand_asset.deleted'])
    expect(removed).toEqual({ 'brand-assets': [LOGO_ROW.object_path, LOGO_ROW.raster_derivative_paths[256]] })
  })

  it('removes the original upload of a font from raw-media as well', async () => {
    const font = { object_path: `${PATH_PREFIX}/font-abc.woff2`, source_object_path: `${PATH_PREFIX}/font-abc-original.ttf`, raster_derivative_paths: {} }
    const { removed } = await deleteAsset({ deletedRow: font })
    expect(removed).toEqual({ 'brand-assets': [font.object_path], 'raw-media': [font.source_object_path] })
  })

  it('keeps the files when the same file was uploaded again in the meantime', async () => {
    const { response, removed } = await deleteAsset({ deletedRow: null })
    expect(response.statusCode).toBe(204)
    expect(removed).toEqual({})
  })

  it('still reports success when the files cannot be removed', async () => {
    const { response, audited } = await deleteAsset({ deletedRow: LOGO_ROW, removeError: { message: 'storage unavailable' } })
    expect(response.statusCode).toBe(204)
    expect(audited).toEqual(['brand_asset.deleted'])
  })
})
