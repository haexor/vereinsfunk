// Paket 052, PR 4: Zeitraeume und Platzierungen der Rangliste, getrennt von den Seiten testbar.

// Eintrag der Ranglistenliste: intern mit Namen, oeffentlich nur mit "#7 M. K.".
export interface RankingListItem {
  key: string
  rank: number
  label: string
  // Verzeichnisperson fuer den Link auf das Profil; die oeffentliche Rangliste setzt sie nie.
  personId?: string
  total: number
  highlight?: boolean
  categories: readonly { name: string; points: number }[]
}

/** Interne Anzeige eines Kaderspielers, "#7 Max Mustermann" bzw. ohne Nummer nur der Name. */
export function playerLabel(player: { jerseyNumber: number | null; firstName: string; lastName: string }): string {
  return `${player.jerseyNumber !== null ? `#${player.jerseyNumber} ` : ''}${player.firstName} ${player.lastName}`
}

/** Auswahl fuer eine Zuordnung: aktive Spieler und der bereits zugeordnete, auch wenn er inaktiv ist. */
export function assignablePlayers<T extends { id: string; active: boolean }>(roster: readonly T[], assignedPlayerId: string | null): T[] {
  return roster.filter((player) => player.active || player.id === assignedPlayerId)
}

export type RankingPeriodKind = 'season' | 'month' | 'all' | 'custom'

export interface RankingRange {
  from?: string
  to?: string
}

/** Erster und letzter Tag eines Monats im Format YYYY-MM. */
export function monthRange(month: string): Required<RankingRange> {
  const [year, monthNumber] = month.split('-').map(Number) as [number, number]
  const lastDay = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate()
  return { from: `${month}-01`, to: `${month}-${String(lastDay).padStart(2, '0')}` }
}

/**
 * Datumsgrenzen fuer GET .../ranking. "Saison" ohne Saisonbeginn faellt auf die gesamte Zeit
 * zurueck; ein freier Zeitraum gibt nur die gesetzten Grenzen weiter.
 */
export function rankingRange(kind: RankingPeriodKind, options: { seasonFrom: string | null; month: string; customFrom: string; customTo: string }): RankingRange {
  switch (kind) {
    case 'season': return options.seasonFrom ? { from: options.seasonFrom } : {}
    case 'month': return monthRange(options.month)
    case 'custom': return {
      ...(options.customFrom ? { from: options.customFrom } : {}),
      ...(options.customTo ? { to: options.customTo } : {}),
    }
    default: return {}
  }
}

/**
 * Farbe des Platzierungsabzeichens: Gold, Silber, Bronze fuer die Plaetze 1 bis 3. Die Plaetze sind
 * dicht (1, 1, 2, 3, ...), ein Gleichstand teilt also die Medaille.
 */
export function placementBadgeClass(rank: number): string {
  if (rank === 1) return 'bg-[#f5c542] text-[#4a3500]'
  if (rank === 2) return 'bg-[#cfd5dc] text-[#2c3640]'
  if (rank === 3) return 'bg-[#dfa16a] text-[#4a2608]'
  return 'bg-[#eef1ea] text-[#5b625d]'
}

/** Dezenter Zeilenhintergrund in der Medaillenfarbe, damit sich die Plaetze 1 bis 3 vom Rest abheben. */
export function placementRowClass(rank: number): string {
  if (rank === 1) return 'bg-[#fdf5d8]'
  if (rank === 2) return 'bg-[#f1f3f6]'
  if (rank === 3) return 'bg-[#fbeee3]'
  return ''
}
