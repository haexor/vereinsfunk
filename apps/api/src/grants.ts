import type { Grant, Permission, Role } from '@vereinsfunk/authorization'

/** Spalten einer Mitgliedschaft, aus denen sich ihre wirksamen Rechte ergeben (specs/008). */
export const GRANT_COLUMNS = 'role, added_permissions, removed_permissions'

export interface GrantRow {
  role: string
  added_permissions?: readonly string[] | null | undefined
  removed_permissions?: readonly string[] | null | undefined
}

export function toGrant(row: GrantRow): Grant {
  const added = (row.added_permissions ?? []) as Permission[]
  const removed = (row.removed_permissions ?? []) as Permission[]
  return added.length === 0 && removed.length === 0 ? (row.role as Role) : { role: row.role as Role, added, removed }
}
