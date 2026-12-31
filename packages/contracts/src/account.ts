import { z } from 'zod'
import { UuidSchema } from './primitives.js'

// specs/011: was eine Person uebergeben muss, bevor sie ihr Konto loeschen kann. organizationId fehlt
// nur bei der Betreiberrolle, sie gehoert zu keinem Verein.
export const AccountDeletionBlockerSchema = z.object({
  reason: z.enum(['last_owner', 'responsible_person', 'editorial_responsible', 'platform_admin']),
  organizationId: UuidSchema.nullable(),
  organizationName: z.string().nullable(),
  // Nur bei einem Kanal, der einer Abteilung gehoert.
  departmentId: UuidSchema.nullable(),
  departmentName: z.string().nullable(),
})
export type AccountDeletionBlocker = z.infer<typeof AccountDeletionBlockerSchema>

export const AccountDeletionBlockersSchema = z.object({ blockers: AccountDeletionBlockerSchema.array() })
