import type { CardType } from '@vereinsfunk/contracts'
import type { CardTier } from '../rating.js'
import { EFFECTS, type EffectLevel } from './effects.js'
import { motifs } from './motifs.js'

export interface CardDesign {
  key: string
  // Zeile ueber dem Namen; Stufenkarten haben keine.
  label: string | null
  top: string
  bottom: string
  panel: string
  highlight: string
  // Farbe von Motiv und Glitzer.
  shine: string
  effects: EffectLevel
  motif: (color: string) => string
}

export interface ClubColors {
  primary: string
  accent: string
}

const DARK = '#0b0f14'

const TIERS: Record<CardTier, Omit<CardDesign, 'highlight'>> = {
  bronze: { key: 'bronze', label: null, top: '#b9824f', bottom: '#5a351b', panel: '#3d2412', shine: '#ffd9b0', effects: EFFECTS.bronze, motif: motifs.bronze },
  silver: { key: 'silver', label: null, top: '#e3e8ee', bottom: '#8b96a3', panel: '#2f3944', shine: '#ffffff', effects: EFFECTS.silver, motif: motifs.silver },
  gold: { key: 'gold', label: null, top: '#f5da84', bottom: '#a87d22', panel: '#2e2208', shine: '#fff3c4', effects: EFFECTS.gold, motif: motifs.gold },
}

// Anlass- und Rollenkarten tragen die Vereinsfarben; unterschieden werden sie durch Motiv und Zeile.
const THEMED: Record<Exclude<CardType, 'player'>, { label: string; motif: CardDesign['motif'] }> = {
  new_signing: { label: 'NEUZUGANG', motif: motifs.arrows },
  man_of_match: { label: 'SPIELER DES SPIELS', motif: motifs.spotlight },
  top_scorer: { label: 'TORSCHÜTZENKÖNIG', motif: motifs.net },
  jubilee: { label: 'JUBILÄUM', motif: motifs.rings },
  season_end: { label: 'SAISONABSCHLUSS', motif: motifs.confetti },
  coach: { label: 'TRAINERTEAM', motif: motifs.tactics },
  staff: { label: 'BETREUERTEAM', motif: motifs.dots },
}

export function cardDesign(type: CardType, tier: CardTier, club: ClubColors): CardDesign {
  if (type === 'player') return { ...TIERS[tier], highlight: club.accent }
  const effects = type === 'coach' || type === 'staff' ? EFFECTS.role : EFFECTS.occasion
  return { key: type, ...THEMED[type], top: club.primary, bottom: DARK, panel: DARK, highlight: club.accent, shine: club.accent, effects }
}
