# Tasks: Card Creator

**Input**: [spec.md](spec.md), [plan.md](plan.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/api.md](contracts/api.md)

Tests stehen vor dem Code, den sie prüfen. Jede Phase ab Phase 2 ist ein eigener PR.

## Phase 1: Setup

- [X] T001 ADR `docs/adr/ADR-016-card-creator.md`: SVG-Renderer, Zugriff nur über die API, Freistellen im Browser (research.md)
- [ ] T002 [P] Skill `.claude/skills/card-design/SKILL.md` und Verweis `.agents/skills/card-design/SKILL.md`: Maße, Zonen, Farbregeln, keine Anlehnung an EA oder Kartendatenbanken, Prüfung am gerenderten PNG (eigener PR, Mensch merged)
- [X] T003 Paket `packages/card-renderer` anlegen (`package.json`, `tsconfig.json`, Einbindung wie `packages/svg-safe`)

## Phase 2: Grundlage (blockiert alle Stories)

- [X] T004 [P] Test `packages/contracts/src/cards.test.ts` für `CardContent` (data-model.md: `name` 1–40, `attributes` sechs Ganzzahlen 1–99, `occasionLine` höchstens 40, `roleTitle` und `since` nur `coach`/`staff`)
- [X] T005 `packages/contracts/src/cards.ts`: `CardTypeSchema`, `CardContentSchema`, Positionsliste; Export in `index.ts`
- [X] T006 [P] Test `packages/card-renderer/src/rating.test.ts`: Gewichte aus research.md, Stufen bis 64 / 65–74 / ab 75
- [X] T007 `packages/card-renderer/src/rating.ts`: `suggestRating`, `cardTier`, Wertebezeichnungen Feld und Tor
- [X] T008 [P] Test `packages/card-renderer/src/renderCard.test.ts`: XML-Escaping, lange Namen werden gestaucht, kein externer Verweis im SVG, Platzhalter ohne Foto
- [X] T009 `packages/card-renderer/src/renderCard.ts` und `layout.ts`: SVG 1000 × 1400 mit Zonen nach Skill; Eingabe Inhalt, Farben, Wappen, Foto, Schrift als Data-URL
- [X] T010 [US3] `packages/card-renderer/src/designs/`: Bronze, Silber, Gold, `new_signing`, `man_of_match`, `top_scorer`, `jubilee`, `season_end`, `coach`, `staff`; Probeblatt ueber `src/samples.test.ts`
- [X] T010a `packages/card-renderer`: SVG durch den Shader aus `prototype/` ersetzen (zehn Effekte, Textebene, PNG), Texte und lange Namen wie bisher getestet; Prototyp löschen
- [X] T010b `packages/card-renderer/src/video.ts`: MP4 in Endlosschleife mit `mediabunny`; Hinweis, wenn der Browser das nicht kann
- [ ] T010c Auf Handy, Safari und Firefox prüfen: Bildrate, PNG, MP4
- [X] T011 Probeblatt (`pnpm --filter @vereinsfunk/card-renderer samples`) prüfen und dem Betreiber zeigen, bevor Phase 3 beginnt

## Phase 3: US1 – Spielerkarte erstellen (P1, MVP)

**Unabhängiger Test**: Karte anlegen, speichern, als PNG laden.

- [X] T012 [US1] `supabase/tests/card_creator.test.sql`: `authenticated` kann keine Kartentabelle lesen oder schreiben; Fremdschlüssel verbinden keine Vereine; Versionen sind nicht änderbar
- [X] T013 [US1] `supabase/migrations/<nächste freie Nummer>_card_creator_module.sql`: Enum-Wert `card_creator`
- [X] T014 [US1] `supabase/migrations/<Nummer danach>_card_creator.sql`: Tabellen und Trigger nach data-model.md, Buckets `card-photos`, `card-frames` privat, `authz.role_permissions` um `card.view`, `card.manage`, Modul in Tarife
- [X] T015 [US1] `card_creator` in `packages/domain/src/modules.ts`, `packages/contracts/src/modules.ts`, Rechte in `packages/authorization/src/index.ts`
- [X] T016 [US1] `hasLeft` aus `apps/api/src/routes/playerboard/players.ts` nach `apps/api/src/services/personGroups.ts` neben `isInTeam` verschieben
- [X] T017 [US1] Routentests `apps/api/src/cards.routes.test.ts` nach contracts/api.md: Rechte, 404 ohne `card.view`, `409 draft_conflict`, `409 consent_missing`, `409 person_not_in_team`, `409 person_left`
- [X] T018 [US1] `apps/api/src/services/cardPhotos.ts`: `cardPhotoConsent` über `evaluateConsent`, `purgeCardPhotos`; Aufrufe in `routes/consent.ts`, `consentPublic.ts`, `dataSubjects.ts`
- [X] T019 [US1] `apps/api/src/routes/cards/cards.ts` und `photos.ts`; Audit `card.version_saved`, `card.version_deleted`, `card_photo.uploaded`
- [X] T020 [US1] `apps/web`: `onnxruntime-web` und `utils/cutout.ts`; Modell mit fester Revision und SHA-256 im `apps/web/Dockerfile`
- [X] T021 [US1] `apps/web/app/components/PlayerCard.vue` (Wappen als SVG ohne `width`/`height` vor dem Zeichnen eine Größe geben) und `CardPhotoEditor.vue` mit Zeilen in `DESIGN.md`
- [X] T022 [US1] `apps/web/app/pages/card-creator/index.vue` und `[personId].vue`; Eintrag in `modules/registry.ts` und `modules/areas.ts`; PNG und MP4 aus `packages/card-renderer`

## Phase 4: US2 – Karten ansehen (P2)

- [X] T023 [US2] Routentest: nur `card.view` sieht je Person die neueste Version, keine Entwürfe
- [X] T024 [US2] Lesende Ansicht in `pages/card-creator/index.vue` mit PNG-Download

## Phase 5: US3 – Anlass- und Rollenkarten (P3)

- [X] T025 [US3] Typwahl und Felder `occasionLine`, `roleTitle`, `since` in `pages/card-creator/[personId].vue`

## Phase 6: US4 – Eigene Rahmen (P4)

- [ ] T026 [US4] Routentest und `routes/cards/frames.ts`: PNG/WebP, 5:7 ±1 %, mindestens 1000 × 1400, höchstens 5 MiB, `rightsConfirmed`
- [ ] T027 [US4] Schablone als PNG, `pages/card-creator/rahmen.vue`, `frameId` im Renderer

## Phase 7: US5 – Import (P5)

- [ ] T028 [US5] Test und `apps/web/app/utils/studioImport.ts`: Zod-Prüfung, nur `data:`-Fotos, Felder aus research.md
- [ ] T029 [US5] `pages/card-creator/import.vue` mit Zuordnung; `source: "studio_import"` ergibt Audit `card.imported`

## Phase 8: Abschluss

- [x] T031 Kartenfotos löschen, wenn eine Einwilligung abläuft oder eine Person austritt (FR-011): nächtlicher Lauf in `apps/worker/src/cardPhotoCleanup.ts`
- [ ] T030 quickstart.md durchlaufen: `supabase test db`, `pnpm test`, `typecheck`, `lint`, `build`

## Phase 9: Mehrere Karten je Person (FR-003a bis FR-003c)

- [X] T032 Migration `2026123111_multiple_cards_per_person.sql`: Eindeutigkeit je Person und Typ entfällt; pgTAP angepasst
- [X] T033 Contracts und `routes/cards/cards.ts`: Übersicht zählt, Sammlung je Person, Speichern je Kartenkennung, Verlauf für alle, Karte löschen
- [X] T034 `pages/card-creator/`: Personenliste mit Suche, Sammlung mit „Neue Karte“, Editor je Karte, Verlauf zum Ansehen

## Abhängigkeiten

T001–T003 → T004–T011 → US1 → US2, US3 → US4, US5. MVP ist US1.
