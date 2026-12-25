# Quickstart

Voraussetzung: Docker, `pnpm install --frozen-lockfile`.

```bash
pnpm db:start
pnpm db:reset
pnpm db:test
pnpm --filter @vereinsfunk/worker exec playwright install chromium
pnpm check
```

Erwartet: alle Prüfungen grün. Zugriffs- und Freigabefälle stehen in `supabase/tests/`, der Umleitungsfall in `apps/worker/src/outboundProxy.test.ts`.
