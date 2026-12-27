# Implementation Plan: Matchspace als Modul, Ausbaustufe 1 (fertige Spiele ansehen)

**Branch**: `feat/matchspace-module` | **Date**: 2026-12-27 | **Spec**: [spec.md](spec.md)

**Umfang**: nur User Story 1 samt Modul und Rechten (FR-001 bis FR-005, FR-019 bis FR-022). Upload, Berechnung, Rückfragen,
Namenszuordnung, Momente, Kontingent und Betreiberseiten folgen in eigenen Plänen.

## Summary

Matchspace wird drittes Modul. Unter "Spiele" stehen die Spiele einer Mannschaft, ein Spiel zeigt seine fertigen Szenen als
begehbare 3D-Ansicht. Der Betreiber stellt Spiele per Skript bereit. Die 3D-Ansicht kommt als Paket aus dem
Matchspace-Repository und wird nicht kopiert. Die Szenendateien liegen in einem privaten Bucket, die API gibt nach der
Rechteprüfung signierte Adressen aus.

## Technical Context

**Language/Version**: TypeScript (strict), SQL (Supabase Postgres)

**Primary Dependencies**: vorhanden: Nuxt 4, Fastify, Supabase, `@haex-space/ui`. Neu: `three` und das Viewer-Paket aus Matchspace.

**Storage**: Tabellen `matchspace_games`, `matchspace_scenes`; privater Bucket `matchspace-scenes`

**Testing**: vitest, pgTAP (`pnpm db:test`), `pnpm check`

**Target Platform**: Browser mit WebGL2; die 3D-Ansicht wird nur im Browser gerendert (die App nutzt sonst SSR)

**Performance Goals**: SC-003 (abspielbar nach 5 s bei 50 Mbit/s), SC-004 (30 Bilder je Sekunde, 22 Spieler)

**Constraints**: Dateigrenze des Speichers in Produktion 50 MiB; größte Szenendatei heute 15 MB

**Scale/Scope**: wenige Spiele mit je wenigen Szenen; eine Szene rund 310 MB

## Constitution Check

| Regel | Stand |
| --- | --- |
| Arbeit im Worktree, PR nach `main` | erfüllt |
| Neue Abhängigkeit nur, wenn nötig | `three` und Viewer-Paket; die Alternative wäre eigener WebGL-Code |
| Keine zweite Fassung von vorhandenem Code | Viewer als Paket, Mannschaftswahl wird verallgemeinert |
| Bausteine aus `DESIGN.md`, Fehlendes zuerst gemeinsam | `MatchStage` kommt nach `components/` und in `DESIGN.md` |
| Dateien bis 500 Zeilen, Tests getrennt | erfüllt |
| Keine Geheimnisse, keine lokalen Pfade | Service-Schlüssel nur aus der Umgebung des Skripts |

Nach dem Entwurf unverändert.

## Reuse

**Wiederverwendet**

- Modulrahmen: `apps/web/app/modules/registry.ts`, `modules/areas.ts`, `middleware/module.global.ts`, `pages/modul-inaktiv.vue`; API-Prüfung `module_disabled` in `apps/api/src/auth.ts` über `permissionModule`
- Signierte Adressen wie `signPhotoUrls` in `apps/api/src/routes/playerboard/photos.ts`, Bucket ohne Richtlinien für `authenticated`
- SQL-Muster "Modul und Recht" wie `has_playerboard_team_permission` in `supabase/migrations/2026100802_playerboard_core.sql`
- `useCan`, `useActiveScope`
- Viewer: `createPhotorealScene` samt Lader aus Matchspace (`web/app/lib/scene/splat/`)

**Erweitert**

- `packages/authorization/src/index.ts`: Rechte `matchspace.view`, `.manage`, `.delete`; Modulzuordnung
- `packages/contracts/src/modules.ts`, `packages/domain/src/modules.ts`: Modul `matchspace`
- SQL-Kopien der Rechte: `authz.has_team_permission`, `authz.has_department_permission`, `authz.role_permissions` (je vollständig ersetzen)
- `pages/plattform-admin/tarife.vue`: Bezeichnung des Moduls
- `composables/usePlayerboardTeam.ts`, `utils/playerboardTeams.ts`, `PlayerboardTeamPicker.vue`, `PlayerboardTeamEmpty.vue`: ohne PlayerBoard im Namen, für beide Module
- `apps/api/src/services/calendarEntries.ts`: `matchspace_games` in `references`
- `apps/api/src/loadTeamScope` (`routes/playerboard/shared.ts`): nach `routes/shared.ts`, für beide Module
- Matchspace-Lader: Adressen kommen aus einer Funktion statt aus Basisordner plus Name; Detailstufen dürfen nachgeladen werden

**Neu**

- Migrationen und Tabellen (es gibt keine Ablage für 3D-Spiele)
- `apps/api/src/routes/matchspace.ts`
- `apps/api/scripts/matchspace-publish.ts` (es gibt kein Importskript)
- Seiten `apps/web/app/pages/matchspace/spiele/index.vue` und `[gameId].vue`
- `apps/web/app/components/MatchStage.vue`
- Paket `photoreal-viewer` im Matchspace-Repository

## UI Building Blocks

**Wiederverwendet**: Layout `default`, `PageHeader`, `ListRow`, `EmptyState`, `ShadcnButton`, `ShadcnSlider`, `Select*`,
`ShadcnSwitch`, Symbole aus `@lucide/vue`

**Erweitert**: Mannschaftswahl (`PlayerboardTeamPicker`, `PlayerboardTeamEmpty`) wird zur gemeinsamen Komponente

**Neu**: `MatchStage` (3D-Fläche mit Leiste: Abspielen, Zeitleiste, Tempo, Kamera, Spieler, Schalter, Vollbild). Nichts
Vorhandenes zeigt eine 3D-Fläche. Zeile in `DESIGN.md`, Abschnitt 4.

**Rückmeldungen**: Laden mit Fortschritt ("7 von 20 Figuren"), Ladefehler rot mit `role="alert"`, ohne WebGL2 ein erklärender
Satz, leere Liste ein Satz. Fehlende Spieler einer Szene bleiben sichtbar benannt.

## Project Structure

```text
supabase/migrations/           2 Migrationen (Enum allein; Rechte, Tabellen, Bucket)
supabase/tests/                matchspace.test.sql
packages/{authorization,contracts,domain}/
apps/api/src/routes/matchspace.ts
apps/api/scripts/matchspace-publish.ts
apps/web/app/pages/matchspace/spiele/
apps/web/app/components/MatchStage.vue
```

Im Matchspace-Repository (eigener PR, zuerst): `packages/photoreal-viewer/`; die Seite `/photoreal` nutzt danach dasselbe Paket.

**Structure Decision**: vorhandenes Monorepo; der Viewer bleibt bei dem Projekt, das das Dateiformat erzeugt, und wird wie
`@haex-space/ui` mit festem Commit eingebunden.

## Reihenfolge

1. Viewer-Paket in Matchspace.
2. Modul, Rechte, Migrationen, Tests.
3. API und Skript zum Bereitstellen.
4. Seiten und `MatchStage`.
5. Tarif freischalten, Szenen bereitstellen, messen (Rechner und Telefon).

## Complexity Tracking

Keine Abweichungen.
