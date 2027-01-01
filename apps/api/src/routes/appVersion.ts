import { AppVersionSchema } from '@vereinsfunk/contracts'
import type { FastifyInstance } from 'fastify'

// Ursprung der Oberflaeche in der App (specs/011): Linux, macOS und iOS, dann Windows und Android.
export const NATIVE_APP_ORIGINS = ['tauri://localhost', 'http://tauri.localhost']

// Zusammen mit dem Bruch anheben, der aeltere Apps ausschliesst (docs/operations/app-release.md).
const MINIMUM_APP_VERSION = '1.0.0'

export function registerAppVersionRoutes(app: FastifyInstance): void {
  app.get('/v1/app-version', async () => AppVersionSchema.parse({ minimumVersion: MINIMUM_APP_VERSION }))
}
