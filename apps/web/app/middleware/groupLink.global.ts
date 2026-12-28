import { findValidScope, fromScopeSelection } from '../composables/useScope'

// Gegenstueck zu withScope(): waehlt die Gruppe aus der Adresse und oeffnet die Seite ohne diese Angabe.
// Laeuft alphabetisch nach auth.global.ts und vor module.global.ts, das die Module der neuen Gruppe prueft.
// Gewaehlt wird nur, was die Person selbst waehlen koennte; was sie dort darf, entscheidet die API.
export default defineNuxtRouteMiddleware(async (to, from) => {
  if (import.meta.server) return
  // specs/007: ?team= bleibt in der Adresse, damit sie sich weitergeben laesst. Gewaehlt wird nur beim
  // Oeffnen oder bei einer anderen Mannschaft, sonst schluege jede Szene den Umschalter oben.
  const { team } = to.query
  if (to.path.startsWith('/matchspace/') && typeof team === 'string') {
    if (useNuxtApp().isHydrating || from.path !== to.path || from.query.team !== team) await selectTeam(team)
    return
  }
  const { verein, bereich, ...query } = to.query
  if (typeof verein !== 'string' || typeof bereich !== 'string') return

  // Beide vor dem ersten await starten, siehe useActiveScope().
  const [session, scope] = await Promise.all([useSession(), useScope()])
  const scopes = session.value?.scopes ?? []
  const organization = scopes.find((item) => item.organizationId === verein)
  const target = organization ? findValidScope(scopes, fromScopeSelection(organization, bereich)) : null
  if (target) scope.value = target
  return navigateTo({ path: to.path, query, hash: to.hash })
})

async function selectTeam(teamId: string) {
  const [session, scope] = await Promise.all([useSession(), useScope()])
  const scopes = session.value?.scopes ?? []
  const target = scopes.map((organization) => findValidScope(scopes, fromScopeSelection(organization, `team:${teamId}`))).find(Boolean)
  if (target) scope.value = target
}
