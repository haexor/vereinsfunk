import type { FastifyInstance } from 'fastify'
import type { ApiRouteContext } from '../context.js'
import { registerCardRoutes } from './cards.js'
import { registerCardPhotoRoutes } from './photos.js'

export function registerCardCreatorRoutes(app: FastifyInstance, context: ApiRouteContext): void {
  registerCardRoutes(app, context)
  registerCardPhotoRoutes(app, context)
}
