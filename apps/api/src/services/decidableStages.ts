import { resolveEnabledModules } from '@vereinsfunk/domain'
import type { SupabaseClient } from '@supabase/supabase-js'
import { loadOrganizationModuleSettings, moduleLayersFor } from '../moduleStatus.js'
import { fetchAllRowsForIds } from '../supabase.js'

export interface DecidableStageCandidate {
  id: string
  position: number
  request: {
    id: string
    invalidated_at: string | null
    self_approval_allowed: boolean
    allow_same_reviewer_across_stages: boolean
  }
  authorId: string | null
  post: { department_id: string | null; team_id: string | null } | null
}

/**
 * Welche der Stufen, in denen die Person als Prueferin eingetragen ist, kann sie noch entscheiden?
 * TS-Gegenstueck zu authz.can_decide_stage() fuer Listen; durchgesetzt wird dort. Zusaetzlich fehlen
 * Beitraege aus Gruppen ohne Social Media, deren Freigabeseite die Oberflaeche nicht oeffnet.
 * Der Service-Client liest nur die eigenen Entscheidungen der Person und die Modulauswahl des Vereins.
 */
export async function decidableStageIds(
  service: SupabaseClient,
  scope: { organizationId: string; userId: string },
  candidates: readonly DecidableStageCandidate[],
): Promise<ReadonlySet<string>> {
  const requestIds = [...new Set(candidates.map((candidate) => candidate.request.id))]
  const [decisions, moduleSettings] = await Promise.all([
    fetchAllRowsForIds<{ approval_request_id: string; approval_stage_id: string }>(requestIds, (batch, from, to) =>
      service.from('approval_decisions').select('approval_request_id, approval_stage_id')
        .eq('organization_id', scope.organizationId).eq('decided_by', scope.userId).in('approval_request_id', batch)
        .order('id', { ascending: true }).range(from, to),
    ),
    loadOrganizationModuleSettings(service, scope.organizationId),
  ])
  const decidedStageIds = [...new Set(decisions.map((decision) => decision.approval_stage_id))]
  const decidedStages = await fetchAllRowsForIds<{ id: string; position: number }>(decidedStageIds, (batch, from, to) =>
    service.from('approval_stages').select('id, position').in('id', batch).order('id', { ascending: true }).range(from, to),
  )
  const positionByStageId = new Map(decidedStages.map((stage) => [stage.id, stage.position]))

  const canDecide = ({ id, position, request, authorId, post }: DecidableStageCandidate): boolean => {
    if (request.invalidated_at) return false
    if (authorId === scope.userId && !request.self_approval_allowed) return false
    const own = decisions.filter((decision) => decision.approval_request_id === request.id)
    if (own.some((decision) => decision.approval_stage_id === id)) return false
    if (!request.allow_same_reviewer_across_stages && own.some((decision) => (positionByStageId.get(decision.approval_stage_id) ?? position) < position)) return false
    if (!post) return true
    return resolveEnabledModules(moduleLayersFor(moduleSettings, { departmentId: post.department_id, teamId: post.team_id })).enabled.includes('social_media')
  }
  return new Set(candidates.filter(canDecide).map((candidate) => candidate.id))
}
