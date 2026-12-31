import { describe, expect, it } from 'vitest'
import { canAssignRole, canRemoveRole, hasPermission, permissionModule, permissions, isAdjusted, withPermission, type Grant } from './index.js'

describe('authorization', () => {
  it('lets editors edit but not approve', () => {
    expect(hasPermission(['editor'], 'post.edit')).toBe(true)
    expect(hasPermission(['editor'], 'post.approve')).toBe(false)
  })

  it('combines permissions from scoped roles', () => {
    expect(hasPermission(['billing_admin', 'approver'], 'post.approve')).toBe(true)
    expect(hasPermission(['billing_admin', 'approver'], 'billing.manage')).toBe(true)
  })

  it('lets department_admin and team_manager manage their own branding, but not editor/contributor', () => {
    expect(hasPermission(['department_admin'], 'brand.manage')).toBe(true)
    expect(hasPermission(['team_manager'], 'brand.manage')).toBe(true)
    expect(hasPermission(['editor'], 'brand.manage')).toBe(false)
    expect(hasPermission(['contributor'], 'brand.manage')).toBe(false)
  })

  it('lets department_admin and team_manager read their directory, but not editor/contributor', () => {
    expect(hasPermission(['department_admin'], 'directory.read')).toBe(true)
    expect(hasPermission(['team_manager'], 'directory.read')).toBe(true)
    expect(hasPermission(['editor'], 'directory.read')).toBe(false)
    expect(hasPermission(['contributor'], 'directory.read')).toBe(false)
  })

  it('lets department_admin manage integration sources, but not team_manager (no team scope on sources)', () => {
    expect(hasPermission(['department_admin'], 'integration.manage')).toBe(true)
    expect(hasPermission(['team_manager'], 'integration.manage')).toBe(false)
  })

  it('reserves organization management for organization roles', () => {
    expect(hasPermission(['organization_admin'], 'organization.manage')).toBe(true)
    expect(hasPermission(['department_admin'], 'organization.manage')).toBe(false)
  })
})

describe('canAssignRole', () => {
  it('never allows assigning organization_owner, even to another organization_owner', () => {
    expect(canAssignRole(['organization_owner'], 'organization_owner')).toBe(false)
  })

  it('lets organization_admin assign roles it covers', () => {
    expect(canAssignRole(['organization_admin'], 'department_admin')).toBe(true)
    expect(canAssignRole(['organization_admin'], 'team_manager')).toBe(true)
  })

  it('never lets organization_admin assign organization_owner', () => {
    expect(canAssignRole(['organization_admin'], 'organization_owner')).toBe(false)
  })

  it('lets a department_admin assign a peer department_admin in the same department', () => {
    expect(canAssignRole(['department_admin'], 'department_admin')).toBe(true)
  })

  it('blocks a department_admin from assigning an organization-level role', () => {
    expect(canAssignRole(['department_admin'], 'organization_admin')).toBe(false)
  })

  it('blocks a team_manager from assigning permissions it lacks', () => {
    expect(canAssignRole(['team_manager'], 'department_admin')).toBe(false)
    expect(canAssignRole(['team_manager'], 'contributor')).toBe(true)
  })

  it('returns false for no roles at all', () => {
    expect(canAssignRole([], 'viewer')).toBe(false)
  })

  it('blocks organization_admin from assigning billing_admin, whose billing.manage it lacks', () => {
    expect(canAssignRole(['organization_admin'], 'billing_admin')).toBe(false)
    expect(canAssignRole(['organization_owner'], 'billing_admin')).toBe(true)
  })

  it('keeps the usual assignments of owners, admins and team managers', () => {
    expect(canAssignRole(['organization_owner'], 'organization_admin')).toBe(true)
    expect(canAssignRole(['organization_admin'], 'social_manager')).toBe(true)
    expect(canAssignRole(['organization_admin'], 'editor')).toBe(true)
    expect(canAssignRole(['department_admin'], 'team_manager')).toBe(true)
    expect(canAssignRole(['department_admin'], 'approver')).toBe(true)
    expect(canAssignRole(['team_manager'], 'player')).toBe(true)
    expect(canAssignRole(['team_manager'], 'viewer')).toBe(true)
  })
})

describe('canRemoveRole', () => {
  // Regression: an earlier version checked only assignment, never removal/demotion -- an
  // organization_admin could remove or demote an organization_owner as long as another owner remained.
  it('blocks organization_admin from removing an organization_owner', () => {
    expect(canRemoveRole(['organization_admin'], 'organization_owner')).toBe(false)
  })

  it('unlike canAssignRole, lets an organization_owner remove another organization_owner', () => {
    expect(canRemoveRole(['organization_owner'], 'organization_owner')).toBe(true)
  })

  it('lets organization_admin remove a peer organization_admin', () => {
    expect(canRemoveRole(['organization_admin'], 'organization_admin')).toBe(true)
  })

  it('blocks a department_admin from removing an organization_admin', () => {
    expect(canRemoveRole(['department_admin'], 'organization_admin')).toBe(false)
  })

  it('lets a department_admin remove a department member it covers', () => {
    expect(canRemoveRole(['department_admin'], 'editor')).toBe(true)
  })

  it('returns false for no roles at all', () => {
    expect(canRemoveRole([], 'viewer')).toBe(false)
  })
})

describe('permissionModule', () => {
  it('assigns every permission to exactly one module or the core', () => {
    expect(Object.keys(permissionModule).sort()).toEqual([...permissions].sort())
  })

  it('keeps the framework permissions in the core, so switching a module off never locks out administration', () => {
    for (const permission of ['organization.manage', 'department.manage', 'team.manage', 'member.invite', 'directory.read', 'consent.manage', 'fixture.manage'] as const) {
      expect(permissionModule[permission]).toBe('core')
    }
    expect(permissionModule['post.publish']).toBe('social_media')
  })
})

describe('Paket 052: PlayerBoard roles', () => {
  it('gives a player read access to trainings only', () => {
    expect(hasPermission(['player'], 'training.view')).toBe(true)
    for (const permission of ['training.manage', 'playerboard.manage', 'post.create', 'member.invite', 'directory.read'] as const) {
      expect(hasPermission(['player'], permission)).toBe(false)
    }
  })

  it('makes team_manager the coach and department_admin the youth lead', () => {
    for (const role of ['team_manager', 'department_admin', 'organization_admin', 'organization_owner'] as const) {
      expect(hasPermission([role], 'training.view')).toBe(true)
      expect(hasPermission([role], 'training.manage')).toBe(true)
      expect(hasPermission([role], 'playerboard.manage')).toBe(true)
    }
    expect(hasPermission(['editor'], 'training.view')).toBe(false)
  })

  it('lets leadership and coaches manage Matchspace and players only watch', () => {
    for (const role of ['organization_owner', 'organization_admin', 'department_admin', 'team_manager'] as const)
      for (const permission of ['matchspace.view', 'matchspace.manage', 'matchspace.delete'] as const)
        expect(hasPermission([role], permission)).toBe(true)
    expect(hasPermission(['player'], 'matchspace.view')).toBe(true)
    expect(hasPermission(['player'], 'matchspace.delete')).toBe(false)
    expect(hasPermission(['viewer', 'social_manager', 'organization_viewer'], 'matchspace.view')).toBe(false)
    expect(permissionModule['matchspace.view']).toBe('matchspace')
  })

  it('lets leadership and coaches edit cards and players only watch', () => {
    for (const role of ['organization_owner', 'organization_admin', 'department_admin', 'team_manager'] as const)
      for (const permission of ['card.view', 'card.manage'] as const) expect(hasPermission([role], permission)).toBe(true)
    expect(hasPermission(['player'], 'card.view')).toBe(true)
    expect(hasPermission(['player'], 'card.manage')).toBe(false)
    expect(hasPermission(['viewer', 'social_manager', 'organization_viewer'], 'card.view')).toBe(false)
    expect(permissionModule['card.view']).toBe('card_creator')
    expect(permissionModule['card.manage']).toBe('card_creator')
  })

  it('assigns the PlayerBoard permissions to the playerboard module', () => {
    expect(permissionModule['training.view']).toBe('playerboard')
    expect(permissionModule['training.manage']).toBe('playerboard')
    expect(permissionModule['playerboard.manage']).toBe('playerboard')
  })

  it('lets a team_manager assign players but a player nobody', () => {
    expect(canAssignRole(['team_manager'], 'player')).toBe(true)
    expect(canAssignRole(['player'], 'team_manager')).toBe(false)
  })
})

describe('Plan 062: Trainer tragen Spiele und Termine ihrer Mannschaft ein', () => {
  it('lets a team manager manage fixtures and events, but no sources or structure', () => {
    for (const permission of ['fixture.manage', 'event.manage'] as const) expect(hasPermission(['team_manager'], permission)).toBe(true)
    for (const permission of ['integration.manage', 'team.manage', 'department.manage'] as const) expect(hasPermission(['team_manager'], permission)).toBe(false)
    expect(hasPermission(['contributor'], 'fixture.manage')).toBe(false)
  })
})

describe('specs/008: Zuteilungen mit Zusaetzen und Abzuegen', () => {
  const teamAdmin: Grant = { role: 'team_manager', added: ['member.invite', 'member.remove'], removed: [] }

  it('combines template, additions and removals', () => {
    const grant: Grant = { role: 'player', added: ['training.manage'], removed: ['matchspace.view'] }
    expect(hasPermission([grant], 'training.manage')).toBe(true)
    expect(hasPermission([grant], 'training.view')).toBe(true)
    expect(hasPermission([grant], 'matchspace.view')).toBe(false)
  })

  it('keeps a permission that a second assignment grants', () => {
    expect(hasPermission([{ role: 'player', added: [], removed: ['training.view'] }, 'team_manager'], 'training.view')).toBe(true)
  })

  it('lets a trainer invite players without administering members', () => {
    expect(hasPermission(['team_manager'], 'player.invite')).toBe(true)
    expect(hasPermission(['team_manager'], 'member.invite')).toBe(false)
    expect(hasPermission(['team_manager'], 'member.remove')).toBe(false)
    expect(hasPermission([teamAdmin], 'member.invite')).toBe(true)
  })

  it('protects an assignment whose additions the actor lacks', () => {
    const player: Grant = { role: 'player', added: ['post.approve'], removed: [] }
    expect(canRemoveRole([teamAdmin], 'player')).toBe(true)
    expect(canRemoveRole([teamAdmin], player)).toBe(false)
  })

  it('counts removals on both sides', () => {
    const reduced: Grant = { role: 'team_manager', added: [], removed: ['matchspace.delete'] }
    expect(canAssignRole([reduced], 'team_manager')).toBe(false)
    expect(canRemoveRole([reduced], reduced)).toBe(true)
  })

  it('lets organization_admin remove billing_admin', () => {
    expect(canRemoveRole(['organization_admin'], 'billing_admin')).toBe(true)
  })
})

describe('specs/009: Schalter einer Zuteilung', () => {
  const coach = { role: 'team_manager' as const, added: [], removed: [] }

  it('adds what the template lacks and takes it back without a trace', () => {
    const on = withPermission(coach, ['post.approve'], true)
    expect(on).toEqual({ added: ['post.approve'], removed: [] })
    expect(withPermission({ ...coach, ...on }, ['post.approve'], false)).toEqual({ added: [], removed: [] })
  })

  it('removes what the template has and restores it without a trace', () => {
    const off = withPermission(coach, ['training.manage'], false)
    expect(off).toEqual({ added: [], removed: ['training.manage'] })
    expect(withPermission({ ...coach, ...off }, ['training.manage'], true)).toEqual({ added: [], removed: [] })
  })

  it('switches both permissions of the admin pair', () => {
    expect(withPermission(coach, ['member.invite', 'member.remove'], true).added).toEqual(['member.invite', 'member.remove'])
    expect(withPermission({ role: 'department_admin', added: [], removed: [] }, ['member.invite', 'member.remove'], false).removed).toEqual(['member.invite', 'member.remove'])
  })

  it('does not call a plain admin adjusted', () => {
    expect(isAdjusted(['member.invite', 'member.remove'], [])).toBe(false)
    expect(isAdjusted(['post.approve'], [])).toBe(true)
    expect(isAdjusted([], ['member.invite', 'member.remove'])).toBe(true)
  })
})
