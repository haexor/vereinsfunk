import type { MatchspaceAccess } from '@vereinsfunk/contracts'

// specs/007: Die Zugangsmarke gilt wenige Minuten. Beim Abspielen laedt der Viewer laufend nach, also
// wird sie vor Ablauf erneuert; alle Aufrufe an den Matchspace-Dienst gehen durch diesen fetch.

/** So lange vor Ablauf gilt die Marke als verbraucht (Millisekunden). */
const EARLY = 60_000

export function createMatchspaceFetch(getAccess: () => Promise<MatchspaceAccess>, fetchFn: typeof fetch = fetch, now: () => number = Date.now) {
  let pending: Promise<MatchspaceAccess> | null = null
  let held: MatchspaceAccess | null = null

  async function access(): Promise<MatchspaceAccess> {
    if (held && Date.parse(held.expiresAt) - now() > EARLY) return held
    // Gleichzeitige Aufrufe teilen sich eine Anfrage; nach einem Fehler fragt der naechste neu.
    pending ??= getAccess().then((value) => (held = value)).finally(() => { pending = null })
    return pending
  }

  const send = async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    const headers = new Headers(init?.headers)
    headers.set('Authorization', `Bearer ${(await access()).token}`)
    return fetchFn(input, { ...init, headers })
  }

  return { access, fetch: send as typeof fetch }
}

/** Alle Aufrufe ueber den gelieferten fetch brechen mit dem Signal ab, etwa beim Verlassen der Szene. */
export function abortingWith(signal: AbortSignal, fetchFn: typeof fetch): typeof fetch {
  return (input, init) => fetchFn(input, { ...init, signal: init?.signal ? AbortSignal.any([init.signal, signal]) : signal })
}
