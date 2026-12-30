import { z } from 'zod'
import { UuidSchema } from './primitives.js'

// specs/009-card-creator: Inhalt einer Sammelkarte. Name steht im Inhalt, Farben und Wappen kommen
// beim Zeichnen aus der aktuellen Marke.

export const PLAYER_CARD_TYPES = ['player', 'new_signing', 'man_of_match', 'top_scorer', 'jubilee', 'season_end'] as const
export const ROLE_CARD_TYPES = ['coach', 'staff'] as const
export const CardTypeSchema = z.enum([...PLAYER_CARD_TYPES, ...ROLE_CARD_TYPES])

export const PlayerPositionSchema = z.enum(['TW', 'IV', 'LV', 'RV', 'LAV', 'RAV', 'ZDM', 'ZM', 'LM', 'RM', 'ZOM', 'LF', 'RF', 'MS', 'ST'])

const AttributeSchema = z.number().int().min(1).max(99)

const CardPhotoPlacementSchema = z.strictObject({
  photoId: UuidSchema,
  useCutout: z.boolean(),
  x: z.number().min(-1000).max(1000),
  y: z.number().min(-1400).max(1400),
  scale: z.number().min(0.2).max(5),
})

const sharedContent = {
  name: z.string().trim().min(1).max(40),
  photo: CardPhotoPlacementSchema.nullable(),
  // null = mitgeliefertes Design.
  frameId: UuidSchema.nullable(),
}

const PlayerContentSchema = z.strictObject({
  ...sharedContent,
  position: PlayerPositionSchema,
  attributes: z.array(AttributeSchema).length(6),
  rating: z.strictObject({ value: AttributeSchema, manual: z.boolean() }),
})

const OccasionContentSchema = PlayerContentSchema.extend({ occasionLine: z.string().trim().max(40).optional() })

const RoleContentSchema = z.strictObject({
  ...sharedContent,
  roleTitle: z.string().trim().min(1).max(40),
  since: z.number().int().min(1900).max(2100).optional(),
})

export type CardType = z.infer<typeof CardTypeSchema>
export type PlayerPosition = z.infer<typeof PlayerPositionSchema>
export type CardPhotoPlacement = z.infer<typeof CardPhotoPlacementSchema>

// Ein Typ fuer alle Karten: welche Felder gesetzt sind, haengt am Kartentyp (parseCardContent).
export type CardContent = {
  name: string
  photo: CardPhotoPlacement | null
  frameId: string | null
  position?: PlayerPosition
  attributes?: number[]
  rating?: { value: number; manual: boolean }
  occasionLine?: string | undefined
  roleTitle?: string
  since?: number | undefined
}

export function cardContentSchemaFor(type: CardType) {
  if (type === 'coach' || type === 'staff') return RoleContentSchema
  return type === 'player' ? PlayerContentSchema : OccasionContentSchema
}

export function parseCardContent(type: CardType, value: unknown): CardContent {
  return cardContentSchemaFor(type).parse(value)
}
