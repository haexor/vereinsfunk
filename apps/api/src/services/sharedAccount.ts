import type { Group } from './groupRights.js'

export interface LinkedPerson extends Group { id: string; hasLeft: boolean }

export const isSameGroup = (a: Group, b: Group) => a.departmentId === b.departmentId && a.teamId === b.teamId

/**
 * Geschwister teilen sich oft das Konto der Eltern. Eine Aufgabe gehoert dann zu der Person ihrer Gruppe und
 * steht nur dann bei allen, wenn sie zu keiner gehoert. Wer ausgetreten ist, behaelt neben gebliebenen
 * Geschwistern nur, was eindeutig die eigene war: Sonst naehme man deren Zugang weg.
 */
export function rolesOfLinkedPerson<T>(person: LinkedPerson, linked: readonly LinkedPerson[], roles: readonly T[], groupOf: (role: T) => Group): T[] {
  const others = linked.filter((other) => other.id !== person.id)
  const stayed = others.filter((other) => !other.hasLeft)
  if (person.hasLeft && stayed.length > 0) {
    return roles.filter((role) => isSameGroup(person, groupOf(role)) && !stayed.some((other) => isSameGroup(other, groupOf(role))))
  }
  return roles.filter((role) => isSameGroup(person, groupOf(role)) || !others.some((other) => isSameGroup(other, groupOf(role))))
}
