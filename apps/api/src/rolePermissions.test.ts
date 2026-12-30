import { readdirSync, readFileSync } from 'node:fs'
import { rolePermissions, type Role } from '@vereinsfunk/authorization'
import { describe, expect, it } from 'vitest'

// specs/008: die Vorlagen stehen in TypeScript und in authz.role_permissions. Der Test liest die
// juengste Migration, die die Funktion definiert, und haelt beide deckungsgleich.
const migrations = new URL('../../../supabase/migrations/', import.meta.url)

function latestSqlRolePermissions(): Map<string, string[]> {
  const definition = readdirSync(migrations)
    .sort()
    .reverse()
    .map((file) => readFileSync(new URL(file, migrations), 'utf8'))
    .flatMap((sql) => sql.match(/FUNCTION authz\.role_permissions\(.*?\$function\$.*?\$function\$|function authz\.role_permissions\(.*?\$\$.*?\$\$/is) ?? [])[0]
  if (!definition) throw new Error('authz.role_permissions not found in the migrations')
  return new Map(
    [...definition.matchAll(/when '(\w+)' then array\[(.*?)\]/gis)].map(([, role, list]) => [role!, [...list!.matchAll(/'([\w.]+)'/g)].map((match) => match[1]!)]),
  )
}

describe('role templates', () => {
  it('match between TypeScript and SQL', () => {
    const sql = latestSqlRolePermissions()
    expect([...sql.keys()].sort()).toEqual(Object.keys(rolePermissions).sort())
    for (const [role, permissions] of Object.entries(rolePermissions)) {
      expect([role, [...sql.get(role)!].sort()]).toEqual([role, [...permissions].sort()])
    }
  })

  it('keeps member administration out of the coach template', () => {
    const coach: Role = 'team_manager'
    expect(latestSqlRolePermissions().get(coach)).not.toContain('member.invite')
  })
})
