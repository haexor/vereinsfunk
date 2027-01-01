import { AppVersionSchema } from '@vereinsfunk/contracts'
import { isOlderVersion } from '../utils/appVersion'
import { nativeAppVersion } from '../utils/nativeApp'
import type { SessionStart } from '../utils/nativeSession'

export type AppStartProblem = 'offline' | 'outdated'

// So lange bleibt das Fenster beim Start hoechstens leer. supabase-js versucht es sonst 30 Sekunden.
const MAX_WAIT_MS = 8000
const VERSION_WAIT_MS = 5000

/** Was den Start der App aufhaelt (specs/011); im Browser immer leer. */
export function useAppStart() {
  return {
    problem: useState<AppStartProblem | null>('app-start-problem', () => null),
    hasKeystore: useState<boolean>('app-has-keystore', () => true),
  }
}

/** Wartet auf die Anmeldung, aber nicht ewig. Gelingt sie spaeter doch, geht es mit `resume` weiter. */
export async function waitForSession(restoring: Promise<SessionStart>, resume: () => Promise<void>): Promise<void> {
  const { problem } = useAppStart()
  const first = await Promise.race([restoring, new Promise<'late'>((resolve) => { setTimeout(() => resolve('late'), MAX_WAIT_MS) })])
  if (first === 'ready') return
  // 'outdated' bleibt: Eine zu alte Version darf auch mit Anmeldung nicht weiter.
  if (problem.value !== 'outdated') problem.value = 'offline'
  // Nicht neu laden: Ein langsames Netz brauchte dann jedes Mal wieder zu lange.
  if (first === 'late') void restoring.then((late) => late === 'ready' ? resume() : undefined).catch(() => undefined)
}

/** Ob die API diese Version noch bedient. Ein Fehler haelt den Start nicht auf. */
export async function checkAppVersion(): Promise<void> {
  const { problem } = useAppStart()
  const { apiBase } = useRuntimeConfig().public
  try {
    const { minimumVersion } = AppVersionSchema.parse(await $fetch(`${apiBase}/v1/app-version`, { timeout: VERSION_WAIT_MS }))
    if (isOlderVersion(await nativeAppVersion(), minimumVersion)) problem.value = 'outdated'
  } catch {
    // Ohne Antwort startet die App normal.
  }
}
