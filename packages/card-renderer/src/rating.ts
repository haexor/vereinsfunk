import type { PlayerPosition } from '@vereinsfunk/contracts'

export type CardTier = 'bronze' | 'silver' | 'gold'

// Gewichte in Prozent je Positionsgruppe (specs/009-card-creator/research.md).
const WEIGHTS = {
  keeper: [22, 18, 10, 25, 5, 20],
  defence: [15, 3, 12, 8, 38, 24],
  attack: [21, 35, 10, 21, 1, 12],
  midfield: [12, 14, 30, 25, 9, 10],
}
const DEFENCE: readonly PlayerPosition[] = ['IV', 'LV', 'RV', 'LAV', 'RAV', 'ZDM']
const ATTACK: readonly PlayerPosition[] = ['ST', 'MS', 'LF', 'RF']

export function suggestRating(position: PlayerPosition, attributes: readonly number[]): number {
  const group = position === 'TW' ? 'keeper' : DEFENCE.includes(position) ? 'defence' : ATTACK.includes(position) ? 'attack' : 'midfield'
  return Math.round(WEIGHTS[group].reduce((sum, weight, index) => sum + weight * (attributes[index] ?? 0), 0) / 100)
}

export function cardTier(rating: number): CardTier {
  if (rating >= 75) return 'gold'
  return rating >= 65 ? 'silver' : 'bronze'
}

const FIELD_LABELS = [['TEM', 'Tempo'], ['SCH', 'Schuss'], ['PAS', 'Passen'], ['DRI', 'Dribbling'], ['VER', 'Verteidigung'], ['KÖR', 'Körper']]
const KEEPER_LABELS = [['HEC', 'Hechten'], ['FAN', 'Fangen'], ['ABS', 'Abschlag'], ['REF', 'Reflexe'], ['TEM', 'Tempo'], ['STE', 'Stellungsspiel']]

export function attributeLabels(position: PlayerPosition): { short: string; long: string }[] {
  return (position === 'TW' ? KEEPER_LABELS : FIELD_LABELS).map(([short, long]) => ({ short: short!, long: long! }))
}
