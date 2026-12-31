# Implementation Plan: Card Creator

**Branch**: `012-card-creator` | **Date**: 2026-12-31 | **Spec**: [spec.md](spec.md)

## Summary

Neues Modul `card_creator` im bestehenden Modulrahmen mit den Rechten `card.view` und `card.manage`. Das framework-freie Paket `packages/card-renderer` zeichnet die Karten mit WebGL2; Vorschau, PNG und MP4 entstehen im Browser aus demselben Shader ([research.md](research.md)). Fotos werden im Browser freigestellt, verkleinert und über die API privat gespeichert. Alle Zugriffe laufen über die API.

## Technical Context

- **Sprache**: TypeScript (strict), SQL (Postgres/Supabase)
- **Neue Abhängigkeiten**: `mediabunny` (MPL-2.0) für das MP4; `onnxruntime-web` (MIT) in `apps/web`; Modell MODNet (Apache-2.0), siehe [research.md](research.md)
- **Speicher**: drei neue Tabellen plus Fototabelle, private Buckets `card-photos` und `card-frames`
- **Tests**: Vitest, pgTAP
- **Projektart**: Monorepo (`apps/api`, `apps/web`, `packages/*`)
- **Ziele**: PNG 1488 × 1968 (Karte 1200 × 1680 mit Lichtschein); Freistellen höchstens 30 s auf einem Mittelklasse-Telefon
- **Randbedingung**: keine Fotos an fremde Dienste; keine EA- oder Futgraphics-Grafiken

## Constitution Check

Geprüft gegen `.spaex/constitution.md` (`.specify/memory/constitution.md` ist eine unausgefüllte Vorlage). Vor und nach dem Entwurf ohne Verletzung.

| Regel | Umsetzung |
|---|---|
| Worktree, PR nach `main`, Rebase-Merge | ein PR je Lieferschritt |
| Vorhandenes erweitern statt parallel bauen | siehe Reuse |
| Tests mit Verhaltensänderung, Isolation positiv und negativ | quickstart, Tasks |
| Quelldateien höchstens 500 Zeilen | Kartenrouten und Renderer je in mehrere Dateien |
| `DESIGN.md`: fehlende Bausteine zuerst gemeinsam anlegen | siehe UI Building Blocks |
| Anweisungsdateien (Skill) nur über PR, Mensch merged | eigener PR für den Skill |

## Reuse

### Unverändert genutzt

- Modulrahmen: `authz.module_enabled`, `requirePermission`/`findDisabledModule` (`apps/api/src/auth.ts:197`)
- Zuteilungen je Person aus specs/008
- Einwilligung: `evaluateConsent` (`packages/domain/src/consent.ts:86`), Zweck `social_media` oder `website`, Medienart `photo`, Abteilung der Mannschaft
- Audit: `createAuditRecorder` (`apps/api/src/routes/shared.ts:71`)
- Zugehörigkeit zur Mannschaft: `isInTeam` (`apps/api/src/services/personGroups.ts:30`), in SQL `authz.person_in_team`
- Mannschaftsbereich: `loadTeamScope` (`apps/api/src/routes/shared.ts`)
- Marke: `useBrands` (`apps/web/app/composables/useBrands.ts:87`) für Farben und Wappen
- Mannschaftswahl: `useModuleTeam`, `ModuleTeamChoice`
- Bildprüfung: `sharp` wie in `apps/api/src/mediaUpload.ts`

### Erweitert

| Artefakt | Bekommt | Betroffene Aufrufer |
|---|---|---|
| `app_module`, `appModules`, `AppModuleSchema`, `permissionModule` | `card_creator` | `apps/api/src/modules.test.ts` |
| `rolePermissions` und `authz.role_permissions` | `card.view`, `card.manage` | `apps/api/src/rolePermissions.test.ts` |
| Tarife | Modul in `premium` und dem kostenlosen Testtarif | Migration |
| `appModuleRegistry`, `areas.ts` | Modul "Card Creator" und Menü | Shell |
| `apps/api/src/services/personGroups.ts` | `hasLeft` aus `routes/playerboard/players.ts` hierher verschoben | PlayerBoard-Kader, Kartenrouten |
| Widerruf in `routes/consent.ts`, `routes/consentPublic.ts`, Löschung in `routes/dataSubjects.ts` | Aufruf `purgeCardPhotos(personId)` | die drei Routen |

### Neu

| Was | Warum nichts Vorhandenes reicht | Ort |
|---|---|---|
| Kartenrenderer | Beitragsbilder entstehen serverseitig aus Fotos (`sharp`, G'MIC); es gibt kein vektorbasiertes Layout | `packages/card-renderer/src/` |
| Kartenverträge | neue Daten | `packages/contracts/src/cards.ts` |
| Kartenrouten | neue Daten | `apps/api/src/routes/cards/` |
| `cardPhotoConsent`, `purgeCardPhotos` | dünne Anbindung von `evaluateConsent` an Karten | `apps/api/src/services/cardPhotos.ts` |
| Freistellen | im Repo nicht vorhanden | `apps/web/app/utils/cutout.ts` |
| Studio-Import lesen | fremdes Format | `apps/web/app/utils/studioImport.ts` |

## UI Building Blocks

**Unverändert genutzt**: `PageHeader`, `EmptyState`, `ModuleTeamChoice`, `ListRow`, `ShadcnButton`, `UiInput`, `Select*`, `SearchableSelect`, `ConfirmDialog` (`confirmAction()`), `.card`, `usePageSaveFab` (für "Version speichern").

**Erweitert**: `modules/areas.ts` um den Bereich Card Creator.

**Neu**, jeweils in `apps/web/app/components/` mit Zeile in `DESIGN.md`:

| Baustein | Warum nicht erweiterbar | Zeile in `DESIGN.md` |
|---|---|---|
| `PlayerCard.vue` | zeigt die gezeichnete Karte; nichts Vergleichbares | Eine Karte; Vorschau und Übersicht, füllt die Breite |
| `CardPhotoEditor.vue` | `PhotoWorkshopCropPanel` schneidet Bilder zu, hier wird ein Motiv in einem festen Rahmen platziert und freigestellt | Foto auf der Karte: wählen, freistellen, verschieben, zoomen; auch per Tastatur |

Rückmeldungen folgen Abschnitt 6 von `DESIGN.md`. Speicherstand des Entwurfs als Satz mit `role="status"`.

## Project Structure

```text
packages/card-renderer/src/     types, renderCard, designs/, text fitting
packages/contracts/src/cards.ts
supabase/migrations/            zwei neue nach der letzten auf main: Enum, dann Tabellen, Rechte, Tarife
supabase/tests/card_creator.test.sql
apps/api/src/routes/cards/      cards.ts, photos.ts, frames.ts
apps/api/src/services/cardPhotos.ts
apps/web/app/pages/card-creator/  index.vue, [personId].vue, rahmen.vue, import.vue
.claude/skills/card-design/SKILL.md  (und .agents/skills/card-design)
docs/adr/ADR-016-card-creator.md
```

## Lieferschritte

1. Skill `card-design`, ADR-016, Renderer mit den Designs (User Story 3 gestalterisch)
2. Modul, Rechte, Daten, API (US1, US2)
3. Editor, Freistellen, PNG, Übersicht (US1, US2, US3)
4. Eigene Rahmen (US4)
5. Import (US5)

## Complexity Tracking

Keine Abweichungen.
