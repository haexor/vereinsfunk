import { z } from 'zod'
import { ConsentRecordSchema, ConsentRequestSchema, ConsentScopeSchema } from './consent.js'
import { DirectoryPersonSchema, PersonGroupSchema } from './integrations.js'
import { InvitationSchema, MemberRoleEntrySchema } from './memberships.js'
import { MemberReviewTrustSchema } from './policy.js'
import { UuidSchema } from './primitives.js'
import { AssignableRoleSchema, RoleSchema, ScopeLevelSchema } from './structure.js'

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
  groups: z.array(PersonGroupSchema),
  hasAccess: z.boolean(),
  hasLeft: z.boolean(),
  // Offene Einladung, die die anfragende Person sehen darf.
  invited: z.boolean(),
  // Es gab Zugang, aber jede Frist ist abgelaufen.
  accessExpired: z.boolean(),
  // Nur Aufgaben auf Ebenen, auf denen die anfragende Person sie auch vergeben oder entziehen darf.
  roles: z.array(z.object({ scope: ScopeLevelSchema, scopeId: UuidSchema, role: RoleSchema })),
  // null: kein Recht darauf, keine Verzeichnisperson oder ausgetreten.
  consent: PersonConsentStateSchema.nullable(),
}).refine((value) => value.personId !== null || value.accountId !== null, { message: 'a row needs a person or an account' })

export const PeopleListResponseSchema = z.object({
  items: z.array(PersonListItemSchema),
  hasMore: z.boolean(),
  // Offene Einladungen der gewaehlten Gruppe, die in keiner Zeile oben stehen: ohne Person oder von jemandem, der ausgetreten ist; unabhaengig von Suche und Filter.
  // personLeft: Die Einladung laesst sich nur noch zurueckziehen.
  looseInvitations: z.array(InvitationSchema.extend({ personLeft: z.boolean() })),
  // Zaehlen die gewaehlte Gruppe, unabhaengig von Suche und Filter. consentOpen null: Einwilligungen nicht sichtbar.
  counts: z.object({ all: z.int().min(0), consentOpen: z.int().min(0).nullable(), withAccess: z.int().min(0) }),
})

const GroupRefSchema = z.object({ scope: ScopeLevelSchema, scopeId: UuidSchema })

/** So viele Personen zeigt die Mitgliederliste je Gruppe. Gruppen, deren Liste die anfragende Person nicht oeffnen darf, fehlen. */
export const GroupSizesResponseSchema = z.object({ sizes: z.array(GroupRefSchema.extend({ people: z.int().min(0) })) })

/** Zugang einer Person oder eines Kontos, mit den Schritten, die die anfragende Person gehen darf. */
export const PersonAccessSchema = z.object({
  // Mindestens eine geltende Aufgabe im Verein, auch wenn sie unten fehlt, weil sie in einer fremden Gruppe liegt.
  hasAccess: z.boolean(),
  // Auch abgelaufene, damit sich ihre Frist verlaengern laesst.
  roles: z.array(MemberRoleEntrySchema.safeExtend({ changeableTo: z.array(AssignableRoleSchema) })),
  invitations: z.array(InvitationSchema),
  // Wo welche weitere Aufgabe zu vergeben ist. Leer: nirgends.
  grantable: z.array(GroupRefSchema.extend({ roles: z.array(AssignableRoleSchema).min(1) })),
  // Je Gruppe mit einer Aufgabe, nur mit Social Media und wer sie verwaltet. record null: nichts Eigenes geregelt.
  trust: z.array(GroupRefSchema.extend({ record: MemberReviewTrustSchema.pick({ submitAllowed: true, reviewRequirement: true, reason: true, expiresAt: true }).nullable() })),
})

/** Ein Konto mit Zugang, das zu keiner Person im Verzeichnis gehoert. */
export const AccountRecordSchema = z.object({
  accountId: UuidSchema,
  name: z.string().min(1),
  access: PersonAccessSchema,
  // Einzige Person ohne Konto mit derselben E-Mail-Adresse.
  suggestedPerson: z.object({ id: UuidSchema, name: z.string().min(1) }).nullable(),
})

/** Verbindet eine Person mit einem Konto, das in einer Gruppe des Anfragenden schon eine Aufgabe hat. */
export const ConnectPersonAccountRequestSchema = z.object({ email: z.string().trim().toLowerCase().pipe(z.email()) })

/** Eine Person mit Zugang und dem Stand ihrer Einwilligung. Wer sie nicht sehen darf, bekommt dieselbe Antwort wie bei einer unbekannten. */
export const PersonRecordSchema = z.object({
  person: DirectoryPersonSchema,
  // Die Person steht auch in Gruppen, die die anfragende Person nicht sieht.
  hasOtherAssignments: z.boolean(),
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
  // null: Die anfragende Person darf nirgends im Verein Zugang geben oder entziehen.
  access: PersonAccessSchema.nullable(),
})

export type PeopleFilter = z.infer<typeof PeopleFilterSchema>
export type PersonConsentState = z.infer<typeof PersonConsentStateSchema>
export type PeopleListQuery = z.infer<typeof PeopleListQuerySchema>
export type PersonListItem = z.infer<typeof PersonListItemSchema>
export type PeopleListResponse = z.infer<typeof PeopleListResponseSchema>
export type GroupSizesResponse = z.infer<typeof GroupSizesResponseSchema>
export type PersonAccess = z.infer<typeof PersonAccessSchema>
export type AccountRecord = z.infer<typeof AccountRecordSchema>
export type PersonRecord = z.infer<typeof PersonRecordSchema>
