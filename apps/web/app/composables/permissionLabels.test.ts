import { describe, expect, it } from 'vitest'
import { adminMark } from './permissionLabels'

describe('adminMark', () => {
  it('names the admin role once', () => {
    expect(adminMark('Trainer', 'team', true)).toBe('Mannschaftsadmin')
    expect(adminMark('Trainer', 'team', false)).toBe('')
    expect(adminMark('Abteilungsadmin', 'department', true)).toBe('')
  })

  it('says when a template called admin no longer is one', () => {
    expect(adminMark('Abteilungsadmin', 'department', false)).toBe('ohne Admin-Rechte')
  })
})
