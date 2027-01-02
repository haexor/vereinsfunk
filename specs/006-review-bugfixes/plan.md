# Implementation Plan: Fehlerbehebungen aus dem Gesamtreview

**Branch**: `fix/full-review` | **Date**: 2026-12-25 | **Spec**: [spec.md](spec.md)

## Summary

Behebt die im Gesamtreview bestätigten Fehler an ihrer Ursache. Datenbankregeln wandern in neue Migrationen, API, Worker und Web werden an den gemeinsamen Stellen korrigiert, die alle Aufrufer benutzen.

## Technical Context

**Language/Version**: TypeScript 6 (strict), Node 24, PL/pgSQL auf Postgres 17
**Primary Dependencies**: Fastify, Nuxt, Supabase, Hatchet, Playwright, Zod. Keine neue Abhängigkeit.
**Storage**: Supabase Postgres und Storage
**Testing**: Vitest, pgTAP
**Target Platform**: Linux-Container, Browser
**Project Type**: Monorepo (`apps/*`, `packages/*`, `supabase`)
**Performance Goals**: unverändert
**Constraints**: angewendete Migrationen bleiben unverändert; keine sichtbare UI-Änderung
**Scale/Scope**: sechs Migrationen, punktuelle Änderungen

## Constitution Check

| Vorgabe | Ergebnis |
|---|---|
| `general-coding`: Worktree, Topic-Branch, Pull Request | erfüllt |
| `ponytail`: Ursache statt Symptom, kleinste Änderung | erfüllt; gemeinsame Funktion statt Einzelstellen |
| `graphify-first-authoring` | siehe Reuse |
| `ui-design` | keine sichtbare UI-Änderung; betroffene Befunde ausgenommen (spec.md, Assumptions) |
| `repo-safety` | keine Secrets, keine lokalen Pfade |
| `.spaex/constitution.md`: RLS mit positiven und negativen Tests, Idempotenz, Audit | je Migration pgTAP-Fälle |

## Project Structure

```text
specs/006-review-bugfixes/   spec, plan, research, data-model, quickstart, tasks, contracts
supabase/migrations/         2026122501 bis 2026122506
supabase/tests/              pgTAP
apps/{api,worker,web}/       Korrekturen mit Tests daneben
packages/*/src/              Korrekturen mit Tests daneben
```

**Structure Decision**: vorhandene Struktur, keine neuen Pakete.

## Reuse

**Reused as it is**

- `isBlockedAddress()`, `assertResolvesPublicly()` (`packages/outbound-fetch/src/index.ts:50`): Adressprüfung des Browser-Proxys
- `fetchAllRows()` (`apps/api/src/supabase.ts`): Blättern der Aufbewahrungsläufe
- `useLatestRequest()` (`apps/web/app/composables/useLatestRequest.ts:13`): verspätete Antworten
- `resolveScheduleDateTime()` (`apps/api/src/services/integrationSync.ts`): Anstoßzeiten
- `removeStorageObjects` in `apps/api/src/routes/retention.ts` als Muster für die Dateilöschung

**Extended**

- `planSync()` (`packages/integrations/src/sync.ts:30`): Datensätze mit Konflikt gelten als vorhanden; Aufrufer `services/sync/{people,teams,fixtures,events}.ts`
- `parseIncomingRows()` (`apps/api/src/services/integrationSync.ts`): nennt die Identität ungültiger Zeilen; dieselben vier Aufrufer
- `createPeopleMatchStrategy()` (`packages/member-directory/src/match.ts:42`): optionale Standardabteilung; Aufrufer `services/sync/people.ts`
- `newGuardedContext()` und Browserstart (`apps/worker/src/browserGuard.ts`, `websiteRenderer.ts`): Verbindungen über den prüfenden Proxy
- `loadScheduleOccasion()` (`apps/api/src/services/scheduleOccasion.ts:41`): Zeitzone über den Service-Client; Aufrufer `textWorkshop.ts`, `content.ts`, `textGenerationSessions.ts`
- `resolveMembershipScope()`, `resolveInvitationScope()`, `resolveDirectoryScope()`: Aufrufer übergeben den Service-Client wie bereits `modules.ts`
- SQL-Funktionen laut data-model.md: `create or replace` auf dem letzten Stand

**New**

- Prüfender CONNECT-Proxy in `apps/worker/src/outboundProxy.ts`. Geprüft: `createGuardedFetch()`, `fetchPublicUrl()` (nur `fetch`, Chromium baut eigene Verbindungen auf) und `guardOutboundRequests()` (Playwright meldet Umleitungsziele nicht).
- Warten auf den Meta-Container in `packages/publishing/src/index.ts`. Geprüft: `usePolling` (Web), `veoSync` (Worker); beide an ihre Umgebung gebunden.

## UI Building Blocks

design: this feature has no user-facing UI, nothing to check.

## Complexity Tracking

Keine Abweichungen.
