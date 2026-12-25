# Tasks: Fehlerbehebungen aus dem Gesamtreview

**Input**: `/specs/006-review-bugfixes/`. **Tests**: verlangt (FR-010), je Aufgabe zuerst der fehlschlagende Test.

## Phase 1: Setup

- [X] T001 Worktree, Abhängigkeiten und grüne Baseline (`pnpm check`, `pnpm db:test`)

## Phase 2: Foundational

- [X] T002 `planSync()` und `parseIncomingRows()` in `packages/integrations/src/sync.ts` und `apps/api/src/services/integrationSync.ts` erweitern
- [X] T003 Scope-Auflösung aller Aufrufer aus `apps/api/src/services/scopeAuthorization.ts` auf den Service-Client umstellen

## Phase 3: User Story 1 (P1)

**Independent Test**: siehe spec.md, Story 1

- [X] T004 [US1] `supabase/migrations/2026122501_approval_publication_integrity.sql` mit pgTAP
- [X] T005 [US1] Absagen und Beitragsstatus in `apps/api/src/routes/approvals.ts`, `publishing.ts`, `textWorkshop.ts`
- [X] T006 [P] [US1] Containerstatus und `verifyToken` in `packages/publishing/src/index.ts`
- [X] T007 [US1] Erneutes Verbinden in `apps/api/src/routes/channelOAuth.ts`

## Phase 4: User Story 2 (P1)

- [X] T008 [US2] `supabase/migrations/2026122502_tenant_and_audit_hardening.sql` mit pgTAP
- [X] T009 [P] [US2] Proxy in `apps/worker/src/outboundProxy.ts`, Einbindung in `apps/worker/src/browserGuard.ts` und `websiteRenderer.ts`
- [X] T010 [P] [US2] `supabase/migrations/2026122503_consent_evidence_retention.sql` mit pgTAP, `apps/api/src/routes/retention.ts`
- [X] T011 [P] [US2] Minderjährigenkennzeichen in `apps/api/src/routes/directory.ts`
- [X] T012 [P] [US2] Nachweis-URL und Anfrage ohne Abteilung in `apps/api/src/routes/consent.ts`, `consentRequests.ts`
- [X] T013 [P] [US2] Kompositionspfad in `apps/api/src/routes/photoLayout.ts`
- [X] T014 [P] [US2] `supabase/migrations/2026122506_playerboard_integrity.sql` mit pgTAP
- [X] T015 [P] [US2] Dateien gelöschter Marken-Assets in `apps/api/src/routes/brandAssets.ts`

## Phase 5: User Story 3 (P2)

- [X] T016 [US3] Ungültige Zeilen und archivierte Mannschaften in `apps/api/src/services/sync/fixtures.ts`, `events.ts`, `people.ts`
- [X] T017 [P] [US3] Zeichensatz in `packages/integrations/src/fileTransport.ts`
- [X] T018 [US3] Standardabteilung in `packages/member-directory/src/match.ts`
- [X] T019 [P] [US3] Stabile Reihenfolge in `apps/api/src/routes/analytics.ts`, `clubSchedule.ts`

## Phase 6: User Story 4 (P2)

- [X] T020 [US4] `supabase/migrations/2026122504_text_workshop_and_channel_keys.sql` mit pgTAP
- [X] T021 [P] [US4] `supabase/migrations/2026122505_stalled_job_recovery.sql` mit pgTAP
- [X] T022 [P] [US4] Zeitzone in `apps/api/src/services/scheduleOccasion.ts`
- [X] T023 [P] [US4] Sitzungsschlüssel in `apps/api/src/services/textGenerationSessions.ts`
- [X] T024 [P] [US4] Netzwerkfehler und Längenkorrektur in `packages/content-engine/src/providerRequest.ts`, `index.ts` und den Workern
- [X] T025 [P] [US4] Erwartbare Konflikte in `apps/api/src/routes/structure.ts`, `members.ts`, `contentStyleProfiles.ts`, `invitations.ts`
- [X] T026 [P] [US4] Tokengrenze in `packages/contracts/src/playerboard.ts`

## Phase 7: User Story 5 (P3)

- [X] T027 [P] [US5] Entwürfe und Bereichswechsel in `apps/web/app/pages/erstellen.vue`
- [X] T028 [P] [US5] Bereichsreste in `verzeichnis.vue`, `einwilligungen.vue`, `assistent.vue`, `datenschutz/anfragen.vue`, `marke.vue`, `struktur.vue`, `composables/useChannels.ts`
- [X] T029 [P] [US5] Einheitliche Antwort in `apps/web/app/pages/anmelden.vue`
- [X] T030 [P] [US5] Mannschaftswechsel in `apps/web/app/components/PlayerboardVeoRadar.vue`, `PlayerboardPersonVeoStats.vue`, `pages/playerboard/analytics.vue`

## Phase 8: User Story 6 (P3)

- [X] T031 [P] [US6] `DATABASE_URL` in `docker-compose.yml`
- [X] T032 [P] [US6] Nebenläufigkeit und Vergleichsbasis in `.github/workflows/images.yml`

## Phase 9: Polish

- [X] T033 Quickstart ausführen, Ledger abschließen, vorhandene Dokumentation anpassen

## Dependencies & Execution Order

T002 vor T016 und T018. T004 vor T005. T020 vor T007. Übrige Stories sind unabhängig. MVP: Story 1.

## Parallel Example

T006, T009, T010 und T017 berühren verschiedene Dateien und laufen gleichzeitig.
