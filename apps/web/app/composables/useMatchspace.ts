import {
  MatchspaceAccessSchema,
  MatchspaceGameSchema,
  MatchspaceGameSummarySchema,
  type MatchspaceGame,
  type MatchspaceGameSummary,
} from '@vereinsfunk/contracts'
import { ApiRequestError } from '../utils/apiClient'
import { createMatchspaceFetch } from '../utils/matchspaceAccess'

// specs/007: Spiele und Dateien kommen direkt vom Matchspace-Dienst; die API stellt nur die Marke aus.
export function useMatchspace() {
  const api = useApiClient()

  /** Zugang einer Mannschaft: ein fetch mit Marke und die Adresse des Dienstes. */
  async function openTeam(teamId: string) {
    const client = createMatchspaceFetch(() => api.request(`/v1/teams/${teamId}/matchspace/access`, { method: 'POST', body: {} }, MatchspaceAccessSchema))
    const baseUrl = (await client.access()).baseUrl.replace(/\/$/, '')

    async function get(path: string): Promise<unknown> {
      const response = await client.fetch(`${baseUrl}${path}`)
      if (!response.ok) throw new ApiRequestError(response.status === 404 ? 'matchspace_missing' : 'matchspace_error', response.status)
      return response.json()
    }

    return {
      fetch: client.fetch,
      sceneBase: (sceneId: string) => `${baseUrl}/scenes/${encodeURIComponent(sceneId)}/`,
      games: async (): Promise<MatchspaceGameSummary[]> => MatchspaceGameSummarySchema.array().parse(await get('/games')),
      game: async (gameId: string): Promise<MatchspaceGame> => MatchspaceGameSchema.parse(await get(`/games/${encodeURIComponent(gameId)}`)),
    }
  }

  return { openTeam }
}
