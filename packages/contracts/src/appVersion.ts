import { z } from 'zod'

// specs/011: aelteste Version der installierten App, die diese API noch bedient.
export const AppVersionSchema = z.object({ minimumVersion: z.string().regex(/^\d+\.\d+\.\d+$/) })
export type AppVersion = z.infer<typeof AppVersionSchema>
