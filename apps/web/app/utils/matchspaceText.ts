import { ApiRequestError } from './apiClient'

// specs/007: Texte der Matchspace-Seiten.

export function matchspaceErrorMessage(error: unknown): string {
  const code = error instanceof ApiRequestError ? error.code : ''
  if (code === 'module_disabled') return 'Matchspace ist hier nicht aktiviert.'
  if (code === 'not_found') return 'Auf die Spiele dieser Mannschaft hast du keinen Zugriff.'
  if (code === 'matchspace_missing') return 'Dieses Spiel gibt es für diese Mannschaft nicht.'
  return 'Die Spiele sind gerade nicht erreichbar. Lade die Seite in ein paar Minuten neu.'
}

/** Datum eines Spiels (JJJJ-MM-TT) ohne Verschiebung durch die Zeitzone. */
export function playedOnLabel(playedOn: string): string {
  return new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${playedOn}T00:00:00Z`))
}

export function sceneLabel(scene: { matchMinute: number; title: string | null }): string {
  const minute = `${Math.floor(scene.matchMinute)}. Minute`
  return scene.title ? `${minute}: ${scene.title}` : minute
}

/**
 * Namen der Figuren fuer die Auswahl: Der Dienst nennt Spieler ohne lesbare Nummer "Gegner ? (opponent-1003)".
 * Die interne Kennung hilft niemandem, gezaehlt wird stattdessen.
 */
export function playerLabels(names: readonly string[]): string[] {
  const counted = new Map<string, number>()
  return names.map((name) => {
    const unknown = /^(.*) \? \([^)]*\)$/.exec(name)?.[1]
    if (!unknown) return name
    const count = (counted.get(unknown) ?? 0) + 1
    counted.set(unknown, count)
    return `${unknown} ohne Nummer (${count})`
  })
}
