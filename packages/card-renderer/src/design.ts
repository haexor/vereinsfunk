import type { CardType } from '@vereinsfunk/contracts'
import { contrastRatio } from '@vereinsfunk/domain'
import { EFFECTS, type CardEffect, type EffectKey } from './effects/index.js'
import type { CardTier } from './rating.js'

export interface ClubColors {
  primary: string
  accent: string
}

export interface CardDesign extends ClubColors {
  effect: EffectKey
  // Zeile ueber dem Namen; Stufenkarten haben keine.
  label: string | null
  // Farbe von Rahmen, Lichtschein und Sternen.
  glow: string
}

const THEMED: Record<Exclude<CardType, 'player'>, { effect: EffectKey; label: string }> = {
  new_signing: { effect: 'storm', label: 'NEUZUGANG' },
  man_of_match: { effect: 'crystal', label: 'SPIELER DES SPIELS' },
  top_scorer: { effect: 'fire', label: 'TORSCHÜTZENKÖNIG' },
  jubilee: { effect: 'fireworks', label: 'JUBILÄUM' },
  season_end: { effect: 'confetti', label: 'SAISONABSCHLUSS' },
  coach: { effect: 'hologram', label: 'TRAINERTEAM' },
  staff: { effect: 'aurora', label: 'BETREUERTEAM' },
}

export function rgb(hex: string): [number, number, number] {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) throw new Error('invalid_color')
  return [1, 3, 5].map((index) => parseInt(hex.slice(index, index + 2), 16) / 255) as [number, number, number]
}

function mix(from: string, to: string, amount: number): string {
  const target = rgb(to)
  return `#${rgb(from).map((value, index) => Math.round((value + (target[index]! - value) * amount) * 255).toString(16).padStart(2, '0')).join('')}`
}

function shiftUntil(color: string, towards: string, enough: (color: string) => boolean): string {
  for (let amount = 0; amount < 1; amount += 0.05) {
    const shifted = amount === 0 ? color : mix(color, towards, amount)
    if (enough(shifted)) return shifted
  }
  return towards
}

/** Die dunklere Vereinsfarbe wird Hintergrund, die hellere Licht, notfalls nachgedunkelt oder aufgehellt. */
export function lightAndShade({ primary, accent }: ClubColors): ClubColors {
  rgb(primary)
  rgb(accent)
  const brightness = (color: string) => contrastRatio(color, '#000000')
  const [dark, light] = brightness(primary) > brightness(accent) ? [accent, primary] : [primary, accent]
  return {
    primary: shiftUntil(dark, '#000000', (color) => contrastRatio('#ffffff', color) >= 4.5),
    accent: shiftUntil(light, '#ffffff', (color) => brightness(color) >= 5),
  }
}

export function cardDesign(type: CardType, tier: CardTier, club: ClubColors): CardDesign {
  const { effect, label } = type === 'player' ? { effect: tier, label: null } : THEMED[type]
  const colors = (EFFECTS[effect] as CardEffect).colors ?? lightAndShade(club)
  return { effect, label, ...colors, glow: colors.accent }
}
