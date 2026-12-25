import type { SupabaseClient } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'
import { loadResolvedBrandColors } from './brandResolution.js'

const organization = {
  primary_color: '#102030', accent_color: '#a0b0c0', allow_department_overrides: true, locked_fields: [],
}
const team = { primary_color: '#304050', accent_color: null }

function serviceWith(rows: Record<string, unknown>) {
  return {
    from(table: string) {
      const query = {
        select: () => query,
        eq: () => query,
        maybeSingle: async () => ({ data: rows[table] ?? null, error: null }),
      }
      return query
    },
  } as unknown as SupabaseClient
}

describe('loadResolvedBrandColors', () => {
  it('uses the team colours although the department has no brand profile yet', async () => {
    const service = serviceWith({ organization_brand_profiles: organization, team_brand_profiles: team })

    expect(await loadResolvedBrandColors(service, 'organization', 'department', 'team'))
      .toEqual({ primaryColor: '#304050', accentColor: '#a0b0c0' })
  })

  it.each([
    ['the department forbids own team brands', {
      organization_brand_profiles: organization,
      department_brand_profiles: { allow_team_overrides: false, locked_fields: [] },
    }],
    ['the club locks the colour', {
      organization_brand_profiles: { ...organization, locked_fields: ['primaryColor'] },
    }],
  ])('keeps the club colour when %s', async (_label, rows) => {
    const service = serviceWith({ ...rows, team_brand_profiles: team })

    expect(await loadResolvedBrandColors(service, 'organization', 'department', 'team'))
      .toEqual({ primaryColor: '#102030', accentColor: '#a0b0c0' })
  })
})
