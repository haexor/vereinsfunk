import { z } from 'zod'
import { ConsentRecordSchema, ConsentRequestSchema, ConsentScopeSchema } from './consent.js'
import { DirectoryPersonSchema } from './integrations.js'
import { UuidSchema } from './primitives.js'
import { RoleSchema, ScopeLevelSchema } from './structure.js'

// Plan 061: alle, die zu einer Gruppe gehoeren, mit und ohne Konto.

export const PeopleFilterSchema = z.enum(['all', 'consent_open', 'with_access'])

/** Genau ein Stand je Person. Orientierung fuer die Liste; ob ein Bild erscheinen darf, prueft das Medien-Gate. */
export const PersonConsentStateSchema = z.enum(['allowed', 'limited', 'expiring', 'requested', 'missing', 'not_yet_valid', 'refused'])

export const PeopleListQuerySchema = z.object({
  departmentId: UuidSchema.optional(),
  teamId: UuidSchema.optional(),
  filter: PeopleFilterSchema.default('all'),
  q: z.string().trim().max(80).default(''),
  // Nur zusammen mit einem Suchbegriff wirksam.
  includeLeft: z.stringbool().default(false),
  offset: z.coerce.number().int().min(0).default(0),
}).refine((value) => !value.teamId || value.departmentId, { message: 'teamId requires departmentId' })

export const PersonListItemSchema = z.object({
  // Verzeichnisperson, Konto oder beides; nie keines von beiden.
  personId: UuidSchema.nullable(),
  accountId: UuidSchema.nullable(),
  name: z.string().min(1),
  departmentId: UuidSchema.nullable(),
  teamId: UuidSchema.nullable(),
  hasAccess: z.boolean(),
  hasLeft: z.boolean(),
  // Nur Aufgaben auf Ebenen, auf denen die anfragende Person sie auch vergeben oder entziehen darf.
  roles: z.array(z.object({ scope: ScopeLevelSchema, scopeId: UuidSchema, role: RoleSchema })),
  // null: kein Recht darauf, keine Verzeichnisperson oder ausgetreten.
  consent: PersonConsentStateSchema.nullable(),
}).refine((value) => value.personId !== null || value.accountId !== null, { message: 'a row needs a person or an account' })

export const PeopleListResponseSchema = z.object({
  items: z.array(PersonListItemSchema),
  hasMore: z.boolean(),
  // Zaehlen die gewaehlte Gruppe, unabhaengig von Suche und Filter. consentOpen null: Einwilligungen nicht sichtbar.
  counts: z.object({ all: z.int().min(0), consentOpen: z.int().min(0).nullable(), withAccess: z.int().min(0) }),
})

/** Eine Person mit dem Stand ihrer Einwilligung. Wer sie nicht sehen darf, bekommt dieselbe Antwort wie bei einer unbekannten. */
export const PersonRecordSchema = z.object({
  person: DirectoryPersonSchema,
  // null: kein Recht, den Stand zu sehen.
  consent: z.object({
    state: PersonConsentStateSchema,
    // Die Einwilligung, aus der sich der Stand ergibt. Alte Zeilen haben einen leeren Umfang.
    record: ConsentRecordSchema.pick({ id: true, origin: true, signedAt: true, signerName: true, signerRole: true, guardianConfirmed: true, validFrom: true, validUntil: true, revokedAt: true })
      .extend({ scopeStructured: ConsentScopeSchema.partial() }).nullable(),
    // Alle, die ein Widerruf beenden muss: Neben einer Papiererklaerung kann eine digitale gelten.
    liveRecordIds: z.array(UuidSchema),
    // Nur mit canManage, denn sie nennt die Adresse der Eltern.
    openRequest: ConsentRequestSchema.nullable(),
    canManage: z.boolean(),
  }).nullable(),
})

export type PeopleFilter = z.infer<typeof PeopleFilterSchema>
export type PersonConsentState = z.infer<typeof PersonConsentStateSchema>
export type PeopleListQuery = z.infer<typeof PeopleListQuerySchema>
export type PersonListItem = z.infer<typeof PersonListItemSchema>
export type PeopleListResponse = z.infer<typeof PeopleListResponseSchema>
export type PersonRecord = z.infer<typeof PersonRecordSchema>
