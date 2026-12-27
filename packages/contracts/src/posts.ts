import { z } from 'zod'
import { MediaGateBlockerSchema } from './media.js'
import { ApprovalDecisionTypeSchema } from './policy.js'
import { UuidSchema } from './primitives.js'
import { MAX_CHARACTERS_CEILING } from './textGeneration.js'

// Plan 060: ein Beitrag auf einer Seite. Werte wie im Enum post_status (packages/domain/src/postStatus.ts).
export const PostStatusSchema = z.enum([
  'draft', 'facts_required', 'generating', 'draft_ready', 'render_queued', 'rendering', 'awaiting_approval', 'changes_requested',
  'approved', 'scheduled', 'publishing', 'published', 'partially_published', 'failed', 'cancelled',
])
export const PostPublicationStatusSchema = z.enum(['queued', 'uploading', 'processing', 'published', 'failed', 'unknown', 'action_required', 'cancelled'])

const TimestampSchema = z.iso.datetime({ offset: true })

// actorName ist null, wenn der Name fuer die Person nicht lesbar ist oder keine Person gehandelt hat.
export const PostHistoryEntrySchema = z.object({
  id: UuidSchema,
  kind: z.enum(['version_created', 'approval_requested', 'route_changed', ...ApprovalDecisionTypeSchema.options]),
  actorName: z.string().nullable(),
  reason: z.string().nullable(),
  createdAt: TimestampSchema,
})

// needs_you haengt an den Rechten der Person, nicht nur am Status (apps/api/src/services/postGroup.ts).
export const PostGroupSchema = z.enum(['needs_you', 'in_progress', 'planned', 'done'])

const PostVersionSummarySchema = z.object({ id: UuidSchema, title: z.string(), authorName: z.string().nullable() })
const PostDecisionSchema = z.object({ stageId: UuidSchema, label: z.string(), isMinorStage: z.boolean(), isOverdue: z.boolean() })

// Stand eines Beitrags aus Sicht der aufrufenden Person; gleich in Liste und Beitragsseite.
export const PostStateSchema = z.object({
  id: UuidSchema,
  organizationId: UuidSchema,
  departmentId: UuidSchema.nullable(),
  teamId: UuidSchema.nullable(),
  status: PostStatusSchema,
  group: PostGroupSchema,
  scheduledFor: TimestampSchema.nullable(),
  // Eingeplant, aber ohne Zeit oder zu lange ueberfaellig: erscheint nicht mehr von selbst.
  needsTime: z.boolean(),
  // Aktuelle Fassung; null, solange noch kein Text uebernommen wurde.
  version: PostVersionSummarySchema.nullable(),
  // Die aufrufende Person hat die aktuelle Fassung geschrieben.
  isOwn: z.boolean(),
  // Die Stufe, die die aufrufende Person jetzt entscheiden kann.
  decision: PostDecisionSchema.nullable(),
  // Offene Freigabe der aktuellen Fassung: wer noch entscheiden kann.
  waitingFor: z.array(z.string()),
  // Zurueckgegeben oder abgelehnt; null auch dann, wenn die Person die Entscheidung nicht lesen darf.
  returned: z.object({ actorName: z.string().nullable(), reason: z.string().nullable() }).nullable(),
  // Die Freigabe gilt nicht mehr, weil sich etwas geaendert hat; der Beitrag muss neu eingereicht werden.
  approvalInvalidated: z.boolean(),
  // Haengende Freigabe, die die Person neu starten kann (reresolve_approval_route).
  restartableApprovalId: UuidSchema.nullable(),
  // Der Beitrag ist ein Entwurf oder braucht eine neue Fassung, und die Person darf ihn weiterschreiben.
  canEdit: z.boolean(),
  // Titel und Text lassen sich aendern. Auch in der Freigabe und danach; der Beitrag braucht dann eine neue.
  canChangeText: z.boolean(),
  // Ein neuer Vorschlag der KI; nicht mehr, sobald eine Person den Text geaendert hat, sonst ginge das verloren.
  canRewrite: z.boolean(),
  canSubmit: z.boolean(),
  publications: z.array(z.object({
    id: UuidSchema,
    platform: z.string(),
    status: PostPublicationStatusSchema,
    scheduledFor: TimestampSchema.nullable(),
  })),
})

export const PostDetailSchema = PostStateSchema.extend({
  version: PostVersionSummarySchema.extend({ caption: z.string() }).nullable(),
  // signedUrl ist null, solange die Datei nicht fertig ist (isReady) oder wenn sie nicht abrufbar ist.
  media: z.array(z.object({
    id: UuidSchema,
    mimeType: z.string().nullable(),
    altText: z.string(),
    isReady: z.boolean(),
    signedUrl: z.url().nullable(),
  })),
  decision: PostDecisionSchema.extend({ blockers: z.array(MediaGateBlockerSchema) }).nullable(),
  canDelete: z.boolean(),
  // Einplanen und Aendern; null, wenn es nichts zu planen gibt oder die Person nicht
  // veroeffentlichen darf.
  publishing: z.object({
    // false, solange das Veroeffentlichen abgeschaltet ist. Aufheben geht trotzdem.
    isEnabled: z.boolean(),
    canSchedule: z.boolean(),
    // Neue Zeit: solange ein Kanal wartet oder gescheitert ist und die Freigabe gilt. Aufheben geht auch ohne.
    canChange: z.boolean(),
    canCancel: z.boolean(),
    // Was dem Erscheinen im Weg steht.
    blockers: z.array(MediaGateBlockerSchema),
    // Leer, solange nichts einzuplanen ist.
    // needsPicture: Die Plattform nimmt keinen Beitrag ohne Bild an, und dieser hat keines.
    // isTextTooLong: Der Text ist laenger, als die Plattform erlaubt.
    channels: z.array(z.object({ id: UuidSchema, platform: z.string(), name: z.string(), needsPicture: z.boolean(), isTextTooLong: z.boolean() })),
  }).nullable(),
  // Neueste zuerst.
  history: z.array(PostHistoryEntrySchema),
})

// Dieselben Grenzen wie change_post_text().
export const ChangePostTextRequestSchema = z.object({
  // Die Fassung, die die Person vor sich hatte.
  expectedVersionId: UuidSchema,
  title: z.string().trim().max(200),
  caption: z.string().trim().min(1).max(MAX_CHARACTERS_CEILING),
})

// Ohne Zeit heisst: sofort.
export const ReschedulePostRequestSchema = z.object({ scheduledFor: TimestampSchema.nullable() })
export const SchedulePostRequestSchema = ReschedulePostRequestSchema.extend({ socialConnectionIds: z.array(UuidSchema).min(1).max(20) })

export const PostListItemSchema = PostStateSchema.extend({
  // Erstes Bild, falls es eines gibt und es abrufbar ist.
  thumbnailUrl: z.url().nullable(),
})

export const PostListQuerySchema = z.object({
  organizationId: UuidSchema,
  departmentId: UuidSchema.optional(),
  teamId: UuidSchema.optional(),
  // open: alles, was noch nicht erschienen oder abgelehnt ist, vollstaendig. done: der Rest, seitenweise.
  view: z.enum(['open', 'done']),
  offset: z.coerce.number().int().min(0).default(0),
})
export const PostListResponseSchema = z.object({ items: z.array(PostListItemSchema), hasMore: z.boolean() })

// Zu welchem Spiel oder Termin welcher Beitrag gehoert.
export const OccasionPostsQuerySchema = z.object({
  organizationId: UuidSchema,
  occasionIds: z.string().transform((value) => value.split(',')).pipe(z.array(UuidSchema).min(1).max(100)),
})
export const OccasionPostsResponseSchema = z.object({ items: z.array(z.object({ occasionId: UuidSchema, postId: UuidSchema })) })

export type OccasionPostsQuery = z.infer<typeof OccasionPostsQuerySchema>
export type OccasionPostsResponse = z.infer<typeof OccasionPostsResponseSchema>
export type PostStatusValue = z.infer<typeof PostStatusSchema>
export type PostGroup = z.infer<typeof PostGroupSchema>
export type PostHistoryEntry = z.infer<typeof PostHistoryEntrySchema>
export type PostState = z.infer<typeof PostStateSchema>
export type PostDetail = z.infer<typeof PostDetailSchema>
export type PostListItem = z.infer<typeof PostListItemSchema>
export type PostListQuery = z.infer<typeof PostListQuerySchema>
export type PostListResponse = z.infer<typeof PostListResponseSchema>
