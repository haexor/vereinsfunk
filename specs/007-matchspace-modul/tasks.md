# Tasks: Matchspace als Modul, Ausbaustufe 1

**Input**: [plan.md](plan.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/api.md](contracts/api.md)

## Phase 1: Matchspace-Repository (eigene Spezifikation und PRs)

- [x] T001 Figuren je Detailstufe und Bewegung in Abschnitten per HTTP-Range laden (kein neues Dateiformat)
- [x] T002 Spielersicht, Auswahl per Klick auf die Figur, Schalter für Namen und Ballspur im Viewer ergänzen
- [x] T003 Viewer als Paket `@matchspace/viewer` (Ordner `web/app/lib`); `/photoreal` benutzt es; Adressen und Zugangsmarke kommen vom Aufrufer
- [x] T004 Dienst `tools/scene_service.py`: Spiele und Szenen, Range, CORS, Prüfung der Zugangsmarke

## Phase 2: Modul und Rechte (Vereinsfunk)

- [ ] T005 Migration `supabase/migrations/2026122702_matchspace_module.sql`: Enum-Wert allein
- [ ] T006 Migration `supabase/migrations/2026122703_matchspace_permissions.sql`: `authz.has_team_permission`, `has_department_permission`, `role_permissions`
- [ ] T007 [P] Rechte und Modul in `packages/authorization`, `packages/contracts/src/modules.ts`, `packages/domain/src/modules.ts` samt Tests
- [ ] T008 [P] pgTAP `supabase/tests/matchspace.test.sql`
- [ ] T009 `loadTeamScope` nach `apps/api/src/routes/shared.ts`, Aufrufer im PlayerBoard umstellen
- [ ] T010 [US1] `apps/api/src/routes/matchspace.ts`: Zugangsmarke; 404 ohne Recht, 403 bei abgeschaltetem Modul; Tests

## Phase 3: Oberfläche (Vereinsfunk)

- [ ] T011 Mannschaftswahl ohne PlayerBoard im Namen (`composables/usePlayerboardTeam.ts`, `utils/playerboardTeams.ts`, Picker, Leerzustand), Aufrufer umstellen
- [ ] T012 Modul in `modules/registry.ts`, `modules/areas.ts`, `pages/plattform-admin/tarife.vue` samt Tests
- [ ] T013 [US1] `components/MatchStage.vue` und Zeile in `DESIGN.md`
- [ ] T014 [US1] `pages/matchspace/spiele/index.vue` und `[gameId].vue` mit Lade-, Leer- und Fehlerzustand

## Phase 4: Betrieb und Prüfung

- [ ] T015 Dienst auf dem vorhandenen Server einrichten, drei Szenen hinkopieren (nur auf Anweisung des Betreibers)
- [ ] T016 [quickstart.md](quickstart.md) durchgehen, Zeiten und Datenmengen an Rechner und Telefon festhalten

Reihenfolge: Phase 1 vor T013/T014; T005 vor T006; Phase 2 vor Phase 3.
