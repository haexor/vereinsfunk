import { readFileSync } from 'node:fs'
import { permissions } from '@vereinsfunk/authorization'
import { describe, expect, it } from 'vitest'
import { permissionLabels } from '../composables/permissionLabels'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')

// Ohne Seiten-Mount nur im Quelltext festzuhalten, dieselbe Bauart wie accessPage.test.ts.
describe('Rechte vergeben (specs/009)', () => {
  const list = read('./mitglieder/rechte/index.vue')
  const page = read('./mitglieder/rechte/[id].vue')
  const switches = read('../components/PermissionSwitches.vue')
  const row = read('../components/AccessRoleRow.vue')

  it('benennt jedes Recht ohne technische Schreibweise', () => {
    expect(Object.keys(permissionLabels).sort()).toEqual([...permissions].sort())
    for (const label of Object.values(permissionLabels)) expect(label).not.toMatch(/[a-z_]+\.[a-z]+/)
  })

  it('zeigt die Zuteilungen der gewaehlten Gruppe und nur Admins', () => {
    expect(list).toContain("useCan('member.invite'")
    expect(list).toContain('entry.scope === level.value && entry.scopeId === groupId')
    expect(list).toContain('?scope=${level}')
  })

  it('verlaesst die Zuteilung beim Gruppenwechsel', () => {
    expect(page).toContain("watch(() => [organizationId.value, departmentId.value, teamId.value].join('|')")
  })

  it('bietet den Link jedem an, der die Rechte sehen darf', () => {
    expect(row).toContain('v-if="entry.canViewRights && !expired"')
  })

  it('nennt die Gruppe, in der geschaltet wird', () => {
    expect(page).toContain('placeLabel(organization, data.scope, data.scopeId)')
  })

  it('leitet in den Schaltern kein Recht selbst her', () => {
    for (const source of [page, switches]) expect(source).not.toMatch(/useCan|canAssignRole|canRemoveRole|hasPermission/)
    expect(switches).toContain('v-if="!item.isLocked"')
  })

  it('speichert gegen den gelesenen Stand und laedt bei Konflikt neu', () => {
    expect(page).toContain('expected: { added: current.added, removed: current.removed }')
    expect(page).toContain("code === 'conflict'")
    expect(page).toContain('await reload()')
    expect(page).toContain('if (isOwnAdmin && isForbidden.value) await router.push(')
  })

  it('fragt, bevor man sich selbst ein Recht entzieht', () => {
    expect(page).toContain('const isOwnLoss = current.userId === session.value?.userId && !isOn')
    expect(page).toContain('if (isOwnLoss && !(await confirmAction(')
  })

  it('fragt vor dem Vorlagenwechsel', () => {
    expect(row).toContain('if (losesAdjustments && !(await confirmAction(')
  })
})
