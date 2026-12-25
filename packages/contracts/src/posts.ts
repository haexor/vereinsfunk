import { z } from 'zod'
import { MediaGateBlockerSchema } from './media.js'
import { ApprovalDecisionTypeSchema } from './policy.js'
import { UuidSchema } from './primitives.js'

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

export const PostDetailSchema = z.object({
  id: UuidSchema,
  organizationId: UuidSchema,
  departmentId: UuidSchema.nullable(),
  teamId: UuidSchema.nullable(),
  status: PostStatusSchema,
  scheduledFor: TimestampSchema.nullable(),
  // Aktuelle Fassung; null, solange noch kein Text uebernommen wurde.
  version: z.object({
    id: UuidSchema,
    title: z.string(),
    caption: z.string(),
    authorName: z.string().nullable(),
  }).nullable(),
  // signedUrl ist null, solange die Datei nicht fertig ist (isReady) oder wenn sie nicht abrufbar ist.
  media: z.array(z.object({
    id: UuidSchema,
    mimeType: z.string().nullable(),
    altText: z.string(),
    isReady: z.boolean(),
    signedUrl: z.url().nullable(),
  })),
  // Die Stufe, die die aufrufende Person jetzt entscheiden kann.
  decision: z.object({
    stageId: UuidSchema,
    label: z.string(),
    isMinorStage: z.boolean(),
    isOverdue: z.boolean(),
    blockers: z.array(MediaGateBlockerSchema),
  }).nullable(),
  // Offene Freigabe der aktuellen Fassung: wer noch entscheiden kann.
  waitingFor: z.array(z.string()),
  // Die Freigabe gilt nicht mehr, weil sich etwas geaendert hat; der Beitrag muss neu eingereicht werden.
  approvalInvalidated: z.boolean(),
  // Die Person kann in der Textwerkstatt an diesem Beitrag weiterarbeiten.
  canEdit: z.boolean(),
  publications: z.array(z.object({
    id: UuidSchema,
    platform: z.string(),
    status: PostPublicationStatusSchema,
    scheduledFor: TimestampSchema.nullable(),
  })),
  // Neueste zuerst.
  history: z.array(PostHistoryEntrySchema),
})

export type PostStatusValue = z.infer<typeof PostStatusSchema>
export type PostHistoryEntry = z.infer<typeof PostHistoryEntrySchema>
export type PostDetail = z.infer<typeof PostDetailSchema>
