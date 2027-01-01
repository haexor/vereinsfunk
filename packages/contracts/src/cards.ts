import { z } from 'zod'
import { UuidSchema } from './primitives.js'

// specs/012-card-creator: Inhalt einer Sammelkarte. Name steht im Inhalt, Farben und Wappen kommen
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

// --- API (contracts/api.md) ---

// Anlasskarten enthalten alle Felder der Spielerkarte, deshalb genuegen zwei Formen zum Lesen.
export const CardContentSchema: z.ZodType<CardContent> = z.union([OccasionContentSchema, RoleContentSchema])

const TimestampSchema = z.iso.datetime({ offset: true })
const RevisionSchema = z.number().int().positive()

const cardState = {
  content: CardContentSchema,
  // null: kein Foto, geloescht oder ohne Einwilligung. Den Grund erfaehrt nur, wer Karten bearbeitet.
  photoUrl: z.url().nullable(),
  photoBlocked: z.boolean(),
}

export const CardDraftSchema = z.object({ ...cardState, revision: RevisionSchema, updatedAt: TimestampSchema })
export const CardVersionSchema = z.object({ ...cardState, id: UuidSchema, number: z.number().int().positive(), createdAt: TimestampSchema })

export const CardSchema = z.object({
  id: UuidSchema,
  personId: UuidSchema,
  teamId: UuidSchema,
  type: CardTypeSchema,
  // null fuer alle, die Karten nur ansehen.
  draft: CardDraftSchema.nullable(),
  // Neueste zuerst; in der Sammlung einer Person nur die neueste.
  versions: z.array(CardVersionSchema),
})

export const CardPhotoSchema = z.object({
  id: UuidSchema,
  url: z.url(),
  cutoutUrl: z.url().nullable(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  createdAt: TimestampSchema,
})

const cardPerson = { personId: UuidSchema, firstName: z.string(), lastName: z.string() }

// Die Uebersicht zaehlt nur: Gezeichnet werden Karten erst in der Sammlung einer Person.
export const TeamCardsSchema = z.object({
  canManage: z.boolean(),
  people: z.array(z.object({ ...cardPerson, cardCount: z.number().int().nonnegative() })),
})

export const PersonCardsSchema = z.object({
  canManage: z.boolean(),
  ...cardPerson,
  // Beides nur fuer Personen, die Karten bearbeiten: sonst null und leer.
  photoAllowed: z.boolean().nullable(),
  photos: z.array(CardPhotoSchema),
  // Juengste zuerst.
  cards: z.array(CardSchema),
})

export const SaveCardDraftRequestSchema = z.strictObject({
  // Legt mit einer neuen Karte fest, welche es ist; danach muss er passen.
  type: CardTypeSchema,
  // Geprueft mit cardContentSchemaFor(type).
  content: z.unknown(),
  // Der zuletzt gelesene Stand; null legt die Karte an.
  expectedRevision: RevisionSchema.nullable(),
  source: z.enum(['studio_import']).optional(),
})
export const SavedCardDraftSchema = z.object({ cardId: UuidSchema, revision: RevisionSchema, updatedAt: TimestampSchema })
export const SaveCardVersionRequestSchema = z.strictObject({ expectedRevision: RevisionSchema })

export type CardDraft = z.infer<typeof CardDraftSchema>
export type CardVersion = z.infer<typeof CardVersionSchema>
export type Card = z.infer<typeof CardSchema>
export type CardPhoto = z.infer<typeof CardPhotoSchema>
export type TeamCards = z.infer<typeof TeamCardsSchema>
export type PersonCards = z.infer<typeof PersonCardsSchema>
export type SaveCardDraftRequest = z.infer<typeof SaveCardDraftRequestSchema>
export type SavedCardDraft = z.infer<typeof SavedCardDraftSchema>
