import type { FastifyRequest } from 'fastify'

/** Suchbegriffe sind Namen von Mitgliedern und gehoeren nicht ins Log. */
export function withoutSearchTerm(url: string): string {
  return url.replace(/([?&](?:q|%71)=)[^&]*/g, '$1[REDACTED]')
}

/** Wie der Standard von Fastify, nur ohne Suchbegriff. */
export function serializeRequest(request: FastifyRequest) {
  return { method: request.method, url: withoutSearchTerm(request.url), host: request.host, remoteAddress: request.ip, ...(request.socket?.remotePort ? { remotePort: request.socket.remotePort } : {}) }
}
