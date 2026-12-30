import type { Group } from './groupRights.js'

export interface LinkedPerson { id: string; hasLeft: boolean; groups: readonly Group[] }

export const isSameGroup = (a: Group, b: Group) => a.departmentId === b.departmentId && a.teamId === b.teamId

/**
 * Geschwister teilen sich oft das Konto der Eltern. Eine Aufgabe gehoert dann zu der Person ihrer Gruppe und
 * steht nur dann bei allen, wenn sie zu keiner gehoert. Wer ausgetreten ist, behaelt neben gebliebenen
 * Geschwistern nur, was eindeutig die eigene war: Sonst naehme man deren Zugang weg.
 */
export function rolesOfLinkedPerson<T>(person: LinkedPerson, linked: readonly LinkedPerson[], roles: readonly T[], groupOf: (role: T) => Group): T[] {
  const isIn = (of: LinkedPerson, role: T) => of.groups.some((group) => isSameGroup(group, groupOf(role)))
  const others = linked.filter((other) => other.id !== person.id)
  const stayed = others.filter((other) => !other.hasLeft)
  if (person.hasLeft && stayed.length > 0) {
    return roles.filter((role) => isIn(person, role) && !stayed.some((other) => isIn(other, role)))
  }
  return roles.filter((role) => isIn(person, role) || !others.some((other) => isIn(other, role)))
}
