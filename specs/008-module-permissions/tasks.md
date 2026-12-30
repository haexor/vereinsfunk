# Tasks: Rechte je Person und Admin-Rollen

**Input**: [spec.md](spec.md), [plan.md](plan.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/api.md](contracts/api.md)

`MIG` = `supabase/migrations/2026123002_permission_adjustments.sql` (eine Migration für das ganze Paket, Abschnitte wachsen je Task). `PGT` = `supabase/tests/module_permissions.test.sql`. Tests stehen vor dem Code, den sie prüfen.

## Phase 1: Setup

- [ ] T001 ADR in `docs/adr/ADR-015-permission-adjustments.md`: Entscheidungen aus research.md (Anpassungen auf Mitgliedschaften, Admin als Rechtepaar, Teilmengenregel mit Abrechnungsausnahme)

## Phase 2: Grundlage (blockiert alle Stories)

- [ ] T002 [P] Tests in `packages/authorization/src/authorization.test.ts`: `Grant` mit Zusätzen und Abzügen; Ergebnis ohne Anpassungen für jede Rolle wie bisher
- [ ] T003 `Grant = Role | { role, added, removed }` und `hasPermission(grants, permission)` mit Ergebnis `(rolePermissions[role] ∪ added) − removed` in `packages/authorization/src/index.ts`; neues Recht `player.invite` (`core`) für `team_manager`, `department_admin`, `organization_admin`, `organization_owner`; `member.invite` und `member.remove` aus `team_manager` entfernen
- [ ] T004 `MIG`: Spalten `added_permissions`, `removed_permissions` (`text[] not null default '{}'`) auf den drei Mitgliedschaftstabellen; Checks: nur Rechte aus `authz.role_permissions('organization_owner')`, `billing.manage` nie in `added_permissions`, `removed_permissions` leer bei `organization_owner`, `member.invite` und `member.remove` je Spalte nur gemeinsam, kein Recht in beiden Spalten; `revoke insert` auf den drei Tabellen von `authenticated`, dann `grant insert (id, organization_id, department_id, team_id, user_id, role, expires_at, created_at, updated_at)` je nach vorhandenen Spalten; in `PGT` der Angriff: Einfügen mit `added_permissions` wird abgelehnt
- [ ] T005 `MIG`: `authz.role_permissions` um `player.invite` ergänzen und `member.invite`/`member.remove` aus `team_manager` entfernen (vollständige Listen, einschließlich Matchspace), `authz.membership_permissions(role, added, removed)` anlegen; Übernahme: `team_manager`-Mitgliedschaften bekommen das Admin-Paar als Zusatz; `invitations.added_permissions` anlegen, bei offenen `team_manager`-Einladungen setzen und in `public.accept_invitation` übernehmen

## Phase 3: US1 – Bestand bleibt gleich (P1, MVP)

**Unabhängiger Test**: Für jede Rolle, jeden Bereich und jedes Recht ist das Ergebnis ohne Anpassungen wie vor der Migration.

- [ ] T006 [US1] `PGT`: Matrix Rolle × Bereich × Recht gegen die heutigen Ergebnisse (als feste Erwartung aus den heutigen Funktionen geschrieben), befristete und abgelaufene Mitgliedschaften; `organization_admin` ohne `billing.manage`
- [ ] T007 [US1] `MIG`: `authz.has_organization_permission`, `has_department_permission`, `has_team_permission` rechnen mit `authz.membership_permissions`; Signaturen und Kaskade unverändert
- [ ] T008 [US1] Rollen-Provider liefert `Grant[]`: `apps/api/src/auth.ts` (`rolesForScope`) und `apps/api/src/services/groupRights.ts`, `services/scopeAuthorization.ts`, `services/personAccess.ts`, `services/agentProposalAuthorization.ts`, `services/personRecord.ts`, `routes/members.ts`, `routes/invitations.ts`, `routes/playerboard/*`, `routes/modules.ts`, `routes/policies.ts`, `routes/policyRules.routes.ts`, `routes/matchspace.ts`, `services/postStates.ts`, `services/postDetail.ts`, `apps/worker/src/context.ts`; Tests in `apps/api/src/auth.test.ts`
- [ ] T009 [US1] `MIG`: `authz.membership_scopes()` liefert Rollenname, bei Anpassungen Objekt `{role, added, removed}`
- [ ] T010 [US1] Vertrag in `packages/contracts/src/memberships.ts` und Verbraucher `apps/web/app/composables/useSession.ts`, `useCan.ts`, `useScope.ts`, `useScopeModules.ts`, `useStartTasks.ts`, `apps/web/app/modules/registry.ts`, `apps/web/app/pages/einstellungen/index.vue` verstehen beide Formen; jede Stelle, die Rollennamen vergleicht, nutzt den Rollennamen aus dem `Grant`
- [ ] T011 [US1] `PGT`: eine vor der Migration offene `team_manager`-Einladung ergibt einen Admin, eine neue nicht; andere Einladungen ergeben Mitgliedschaften ohne Anpassungen

## Phase 4: US2 – Admin passt Rechte an (P2)

**Unabhängiger Test**: Ein Mannschaftsadmin ergänzt und entzieht ein einzelnes Recht.

- [ ] T012 [US2] `PGT`: erlaubt/abgelehnt für eigene und fremde Rechte, Person ohne Admin-Rolle, Entfernen/Befristen/Rollenwechsel einer Zuteilung mit Zusätzen, die man nicht hat, neu ernannter Trainer ist kein Admin, andere Mannschaft, anderer Verein, Inhaber, Admin-Paar, veralteter `expected`-Stand, `organization_admin` entfernt `billing_admin`, Rollenwechsel setzt Anpassungen zurück
- [ ] T013 [P] [US2] Tests in `packages/authorization/src/authorization.test.ts` für `canAssignRole`/`canRemoveRole` nach Teilmengenregel
- [ ] T014 [US2] `packages/authorization/src/index.ts`: `canAssignRole`, `canRemoveRole` nach Teilmengenregel (Entziehen ohne `billing.manage`), `canRemoveRole` bekommt den `Grant` der Zielzuteilung, `roleRank` entfällt; Aufrufer `routes/members.ts`, `services/scopeAuthorization.ts`
- [ ] T015 [US2] `MIG`: `authz.can_assign_role` nach derselben Regel; `authz.can_remove_role` neu mit `(…, role, added, removed)`: alte Funktion entfernen, die drei `*_memberships_delete`-Regeln, `change_membership_role` und `set_membership_expiry` anpassen; `role_rank` und `actor_max_role_rank` entfernen, wenn ungenutzt
- [ ] T016 [US2] `MIG`: `public.set_membership_permissions(scope, membership_id, added, removed, expected_added, expected_removed)` mit Zeilensperre, `member.invite`-Prüfung, Teilmengenprüfung der wirksamen Rechte vorher und nachher, Fehler `conflict` bei abweichendem Stand
- [ ] T017 [US2] Routentest und `PATCH /v1/memberships/:scope/:membershipId/permissions` gemäß contracts/api.md in `apps/api/src/routes/members.ts` mit Zod-Schema in `packages/contracts/src/memberships.ts`; die Mitgliederliste liefert `added`/`removed` je Eintrag
- [ ] T018 [US2] `player.invite` erlaubt Anlegen, Sehen, erneutes Senden und Zurückziehen nur für Einladungen mit Rolle `player` (`apps/api/src/routes/invitations.ts`, Einladungsfunktionen, `invitations_select_admin` und die Änderungsregel für `revoked_at` in `MIG`) und das Lesen der Mannschaftsmitglieder (Regel `team_memberships_select` in `MIG`); positive und negative Tests
- [ ] T019 [US2] Prüferkreis nach wirksamem `post.approve`: `authz.resolve_review_route` in `MIG` und `membersWithApprovePermission` in `apps/api/src/services/approvalRouting.ts`; Tests für ergänztes und entzogenes Recht

## Phase 5: US3 – Modulrahmen (P3)

- [ ] T020 [US3] `PGT` und `apps/api/src/auth.test.ts`: ergänztes Modulrecht wirkt bei abgeschaltetem Modul nicht und nach dem Einschalten wieder

## Phase 6: US4 – Audit (P4)

- [ ] T021 [US4] Audit `membership.permissions_changed` mit Vorher/Nachher in `apps/api/src/routes/members.ts`, Routentest

## Phase 7: Abschluss

- [ ] T022 Test, dass `rolePermissions` und `authz.role_permissions` für jede Rolle gleich sind (FR-010), als neue Datei `apps/api/src/rolePermissions.test.ts` nach dem Muster von `apps/api/src/modules.test.ts`, die die Listen aus der neuesten Definition in `supabase/migrations` liest
- [ ] T023 `quickstart.md` durchlaufen: `supabase test db`, `pnpm test`, `typecheck`, `lint`, `build`; Ergebnisse berichten

## Abhängigkeiten

T001 → T002–T005 → US1 (T006–T011) → US2 (T012–T019) → US3, US4 → Abschluss. US3 und US4 sind voneinander unabhängig. Parallel möglich: T002 und T013 mit den SQL-Tasks.

## Vorgehen

MVP ist US1: Umstellung ohne Verhaltensänderung, für sich auslieferbar. US2 folgt im selben Branch.
