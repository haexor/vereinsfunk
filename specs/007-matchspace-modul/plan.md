# Implementation Plan: Matchspace als Modul, Ausbaustufe 1 (fertige Spiele ansehen)

**Branch**: `feat/matchspace-module` | **Date**: 2026-12-27 | **Spec**: [spec.md](spec.md)

**Umfang**: nur User Story 1 samt Modul und Rechten (FR-001 bis FR-005, FR-019 bis FR-022). Upload, Berechnung, Rückfragen,
Namenszuordnung, Momente, Kontingent und Betreiberseiten folgen in eigenen Plänen.

## Summary

Matchspace wird drittes Modul. In Vereinsfunk entstehen nur die Oberfläche und die Entscheidung, wer was sehen darf. Videos,
Berechnung, Spiele und 3D-Daten gehören dem Matchspace-Dienst auf einem eigenen Server mit GPU. Die Vereinsfunk-API prüft
Modul und Recht und stellt eine kurz gültige Zugangsmarke aus; damit holt der Browser die Daten direkt vom Matchspace-Dienst.
Die 3D-Daten werden beim Abspielen nachgeladen, nie als Ganzes.

**Zum Start** rechnet der Rechner des Betreibers. Der Matchspace-Dienst läuft ohne GPU auf dem vorhandenen Server und liefert
die dorthin kopierten Ergebnisse aus. Wenn das Angebot etabliert ist, ziehen Dienst und Berechnung auf einen GPU-Server
([research.md](research.md), R3).

## Technical Context

**Language/Version**: TypeScript (strict), SQL (Supabase Postgres); der Matchspace-Dienst in Python

**Primary Dependencies**: vorhanden: Nuxt 4, Fastify, Supabase, `@haex-space/ui`. Neu: `three` und das Viewer-Paket aus Matchspace.

**Storage**: in Vereinsfunk keine neuen Tabellen und kein Bucket; Spiele und Dateien liegen beim Matchspace-Dienst

**Testing**: vitest, pgTAP (`pnpm db:test`), `pnpm check`

**Target Platform**: Browser mit WebGL2; die 3D-Ansicht wird nur im Browser gerendert (die App nutzt sonst SSR)

**Performance Goals**: SC-003 (abspielbar nach 5 s bei 50 Mbit/s), SC-004 (30 Bilder je Sekunde, 22 Spieler)

**Constraints**: der Aufwand beim Ansehen darf nicht mit der Spiellänge wachsen (ganzes Spiel)

**Scale/Scope**: in dieser Stufe unsere kurzen Szenen; das Format muss ein ganzes Spiel tragen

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
- SQL-Muster "Modul und Recht" wie `has_playerboard_team_permission` in `supabase/migrations/2026100802_playerboard_core.sql`
- `useCan`, `useActiveScope`
- Viewer: `createPhotorealScene` samt Lader aus Matchspace (`web/app/lib/scene/splat/`)

**Erweitert**

- `packages/authorization/src/index.ts`: Rechte `matchspace.view`, `.manage`, `.delete`; Modulzuordnung
- `packages/contracts/src/modules.ts`, `packages/domain/src/modules.ts`: Modul `matchspace`
- SQL-Kopien der Rechte: `authz.has_team_permission`, `authz.has_department_permission`, `authz.role_permissions` (je vollständig ersetzen)
- `pages/plattform-admin/tarife.vue`: Bezeichnung des Moduls
- `composables/usePlayerboardTeam.ts`, `utils/playerboardTeams.ts`, `PlayerboardTeamPicker.vue`, `PlayerboardTeamEmpty.vue`: ohne PlayerBoard im Namen, für beide Module
- `loadTeamScope` (`apps/api/src/routes/playerboard/shared.ts`): nach `routes/shared.ts`, für beide Module
- Matchspace-Lader: Adressen und Zugangsmarke kommen vom Aufrufer; Figuren und Bewegung werden stückweise geladen

**Neu**

- Migrationen für Modul und Rechte
- `apps/api/src/routes/matchspace.ts` (Zugangsmarke; es gibt keine Ausgabe von Marken für fremde Dienste)
- Seiten `apps/web/app/pages/matchspace/spiele/index.vue` und `[gameId].vue`
- `apps/web/app/components/MatchStage.vue`
- im Matchspace-Repository: Paket `photoreal-viewer` und der Dienst, der Spiele und Dateien ausliefert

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
Vereinsfunk
  supabase/migrations/           2 Migrationen (Enum allein; Rechte)
  supabase/tests/                matchspace.test.sql
  packages/{authorization,contracts,domain}/
  apps/api/src/routes/matchspace.ts
  apps/web/app/pages/matchspace/spiele/
  apps/web/app/components/MatchStage.vue

Matchspace (eigene PRs, zuerst)
  packages/photoreal-viewer/     auch von der Seite /photoreal benutzt
  server/                        Spiele, Dateien, Prüfung der Zugangsmarke; später die Berechnung
```

**Structure Decision**: Vereinsfunk enthält die Oberfläche, Matchspace alles, was Videos und 3D-Daten berührt.

## Reihenfolge

1. In Matchspace: Format zum Nachladen, Viewer-Paket, Dienst mit unseren Szenen.
2. In Vereinsfunk: Modul, Rechte, Zugangsmarke.
3. Seiten und `MatchStage`.
4. Dienst auf dem vorhandenen Server betreiben, fertige Szenen vom Rechner dorthin kopieren, Tarif freischalten, messen (Rechner und Telefon).

## Complexity Tracking

Keine Abweichungen.
