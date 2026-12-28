import { z } from 'zod'

// specs/007-matchspace-modul, contracts/api.md: die Zugangsmarke stellt die API aus; Spiele und
// Szenen kommen direkt vom Matchspace-Dienst, deshalb prueft der Browser auch sie.

// Ids des Dienstes sind Datei- und Ordnernamen: keine Trenner, kein fuehrender Punkt.
export const MatchspaceIdSchema = z.string().regex(/^[A-Za-z0-9_-][A-Za-z0-9._-]*$/).max(120)

export const MatchspaceAccessSchema = z.object({
  token: z.string().min(1),
  // Restlaufzeit ab Empfang: die Uhr des Geraets darf falsch gehen.
  expiresInSeconds: z.number().int().positive(),
  baseUrl: z.url(),
})

export const MatchspaceGameSummarySchema = z.object({
  id: MatchspaceIdSchema,
  opponentName: z.string(),
  playedOn: z.iso.date(),
  sceneCount: z.number().int().nonnegative(),
})

export const MatchspaceSceneSchema = z.object({
  id: MatchspaceIdSchema,
  matchMinute: z.number().nonnegative(),
  title: z.string().nullable(),
})

export const MatchspaceGameSchema = z.object({
  id: MatchspaceIdSchema,
  opponentName: z.string(),
  playedOn: z.iso.date(),
  scenes: z.array(MatchspaceSceneSchema),
})

export type MatchspaceAccess = z.infer<typeof MatchspaceAccessSchema>
export type MatchspaceGameSummary = z.infer<typeof MatchspaceGameSummarySchema>
export type MatchspaceScene = z.infer<typeof MatchspaceSceneSchema>
export type MatchspaceGame = z.infer<typeof MatchspaceGameSchema>
