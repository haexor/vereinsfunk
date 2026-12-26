import { createClient } from '@supabase/supabase-js'
import type { WorkerEnvironment } from '@vereinsfunk/config'
import { UuidSchema } from '@vereinsfunk/contracts'
import { PUBLICATION_GRACE_MS } from '@vereinsfunk/domain'
import { z } from 'zod'

// Plan 060: Der Worker findet faellige Veroeffentlichungen, die API sendet sie. Zwischen beiden geht
// nur die ID hin und das Ergebnis zurueck; Texte, Medien und Zugangsdaten bleiben in der API.

type ExecutionResult = { status: number; error: string | null }
export interface DuePublicationDependencies {
  /** Faellig in der letzten Stunde, aelteste zuerst; overdue zaehlt, was laenger liegt und eine neue Zeit braucht. */
  listDue(): Promise<{ ids: string[]; overdue: number }>
  execute(publicationId: string): Promise<ExecutionResult>
  log(fields: Record<string, unknown>, message: string): void
}
export interface DuePublicationRunner { run(): Promise<void> }

const PARALLEL_EXECUTIONS = 4
const MAX_PER_RUN = 200
// Instagram laedt Bilder asynchron, ein Aufruf kann rund 100 Sekunden dauern (docs/operations/publishing.md).
const EXECUTION_TIMEOUT_MS = 180_000

/** Ein Takt. Was die API ablehnt, bleibt eingeplant und kommt beim naechsten Takt wieder, bis die Stunde um ist. */
export async function runDuePublications({ listDue, execute, log }: DuePublicationDependencies): Promise<void> {
  const { ids, overdue } = await listDue()
  if (ids.length === 0) return
  const counts = { sent: 0, refused: 0, failed: 0 }
  const waiting = [...ids]
  let stop: 'disabled' | 'unauthorized' | null = null
  await Promise.all(Array.from({ length: PARALLEL_EXECUTIONS }, async () => {
    for (let id = waiting.shift(); id !== undefined && !stop; id = waiting.shift()) {
      const result = await execute(id).catch((error: unknown): ExecutionResult => {
        log({ err: error, publicationId: id }, 'publication call failed')
        return { status: 0, error: 'call_failed' }
      })
      if (result.status === 503 && result.error === 'publishing_disabled') stop = 'disabled'
      else if (result.status === 401) stop = 'unauthorized'
      else if (result.status === 200) counts.sent += 1
      else if (result.status >= 400 && result.status < 500) counts.refused += 1
      else counts.failed += 1
    }
  }))
  if (stop === 'unauthorized') throw new Error('the API refused INTERNAL_API_TOKEN')
  if (stop === 'disabled') log({ due: ids.length, overdue }, 'publishing is disabled, due publications left alone')
  else log({ due: ids.length, ...counts, overdue }, 'due publications processed')
}

/** null ohne API-Adresse und Schluessel. */
export function createDuePublicationRunner(
  config: Pick<WorkerEnvironment, 'SUPABASE_URL' | 'SUPABASE_SERVICE_ROLE_KEY' | 'API_INTERNAL_BASE_URL' | 'INTERNAL_API_TOKEN'>,
  log: DuePublicationDependencies['log'],
): DuePublicationRunner | null {
  const { API_INTERNAL_BASE_URL: baseUrl, INTERNAL_API_TOKEN: token } = config
  if (!baseUrl || !token) return null
  const supabase = createClient(config.SUPABASE_URL, config.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } })
  return {
    run: () => runDuePublications({
      log,
      async listDue() {
        const now = Date.now()
        const oldest = new Date(now - PUBLICATION_GRACE_MS).toISOString()
        const [due, overdue] = await Promise.all([
          supabase.from('publications').select('id').eq('status', 'queued').gte('scheduled_for', oldest).lte('scheduled_for', new Date(now).toISOString())
            .order('scheduled_for').order('id').limit(MAX_PER_RUN),
          supabase.from('publications').select('id', { count: 'exact', head: true }).eq('status', 'queued').lt('scheduled_for', oldest),
        ])
        if (due.error) throw due.error
        if (overdue.error) throw overdue.error
        return { ids: z.array(z.object({ id: UuidSchema })).parse(due.data).map((row) => row.id), overdue: overdue.count ?? 0 }
      },
      async execute(publicationId) {
        const response = await fetch(new URL(`/v1/internal/publications/${publicationId}/execute`, baseUrl), {
          method: 'POST', headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(EXECUTION_TIMEOUT_MS),
        })
        const body = z.object({ error: z.string().nullish() }).safeParse(await response.json().catch(() => null))
        return { status: response.status, error: body.data?.error ?? null }
      },
    }),
  }
}
