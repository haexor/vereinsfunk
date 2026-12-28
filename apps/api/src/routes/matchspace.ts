import { hasPermission } from '@vereinsfunk/authorization'
import { MatchspaceAccessSchema, UuidSchema } from '@vereinsfunk/contracts'
import type { FastifyInstance } from 'fastify'
import { createHmac } from 'node:crypto'
import { z } from 'zod'
import type { ApiRouteContext } from './context.js'
import { loadTeamScope } from './shared.js'

// specs/007-matchspace-modul: Vereinsfunk entscheidet, wer die Spiele einer Mannschaft sehen darf, und
// unterschreibt eine kurz gueltige Marke. Spiele und Dateien liefert der Matchspace-Dienst selbst aus.

export const ACCESS_SECONDS = 600

/** base64url(JSON {team, exp}) "." base64url(HMAC-SHA256 des ersten Teils) -- so prueft es der Dienst. */
export function signAccess(teamId: string, expires: number, secret: string): string {
  const payload = Buffer.from(JSON.stringify({ team: teamId, exp: expires })).toString('base64url')
  return `${payload}.${createHmac('sha256', secret).update(payload).digest('base64url')}`
}

export function registerMatchspaceRoutes(app: FastifyInstance, context: ApiRouteContext): void {
  const { environment, requireAuth, roleProvider, moduleStatusProvider, supabaseClients } = context

  app.post('/v1/teams/:teamId/matchspace/access', async (request, reply) => {
    if (!(await requireAuth(request, reply))) return reply
    const { teamId } = z.object({ teamId: UuidSchema }).parse(request.params)
    const scope = await loadTeamScope(supabaseClients.forService(), teamId)
    // Wer die Mannschaft nicht sehen darf, erfaehrt nicht, ob es sie gibt: 404 statt 403.
    if (!scope || !hasPermission(await roleProvider.rolesForScope(request.auth!, scope), 'matchspace.view'))
      return reply.code(404).send({ error: 'not_found', correlationId: request.id })
    if (!(await moduleStatusProvider.modulesForScope(scope)).enabled.includes('matchspace'))
      return reply.code(403).send({ error: 'module_disabled', module: 'matchspace', correlationId: request.id })
    const { MATCHSPACE_URL: baseUrl, MATCHSPACE_SECRET: secret } = environment
    if (!baseUrl || !secret) return reply.code(503).send({ error: 'matchspace_unavailable', correlationId: request.id })
    const expires = Math.floor(Date.now() / 1000) + ACCESS_SECONDS
    reply.header('Cache-Control', 'no-store')
    return MatchspaceAccessSchema.parse({ token: signAccess(teamId, expires, secret), expiresAt: new Date(expires * 1000).toISOString(), baseUrl })
  })
}
