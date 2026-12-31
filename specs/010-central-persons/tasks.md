# Tasks: Personen nur an einer Stelle

**Input**: [spec.md](spec.md), [plan.md](plan.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/api.md](contracts/api.md)

Tests stehen vor dem Code, den sie prüfen. Phasen 1 bis 4 sind ein PR (Zuordnungen), Phase 5 ein zweiter (PlayerBoard).

## Phase 1: Grundlage (blockiert alles Weitere)

- [X] T001 `supabase/tests/person_assignments.test.sql`: RLS positiv und negativ (Verein, Abteilung, Mannschaft, fremder Verein); Fremdschlüssel verbinden keine Vereine; keine Schreibrechte für `authenticated`; Löschen von Mannschaft und Abteilung nach research.md R6; Wächter gegen Funktionen, die noch die alten Spalten der Person lesen
- [ ] T002 Test der Datenübernahme in derselben Datei oder unter `supabase/tests/`: aktiver und inaktiver Kadereintrag in zweiter Mannschaft, Person ohne Gruppe, nur Abteilung, Person aus einer Quelle; Kadereinträge und Punkte unverändert (offen: nur von Hand geprüft, kein dauerhafter Test – nach der Migration gibt es die alten Spalten nicht mehr)
- [X] T003 `supabase/migrations/2026123102_person_assignments.sql`: Tabelle, Indizes, RLS, Trigger, Datenübernahme, `authz.has_person_permission`, `authz.person_in_team`, alle Policies und Funktionen aus data-model.md (auch `playerboard_create_player`) umstellen, alte Spalten entfernen; bestehende pgTAP-Tests und `supabase/seed.sql` anpassen
- [X] T004 [P] Vertragstests in `packages/contracts/src/integrations.test.ts`: `assignments`, `hasOtherAssignments`, `allowDuplicate`, strikte Eingaben
- [X] T005 `packages/contracts/src/{integrations,people,personProfile}.ts` nach contracts/api.md; `packages/member-directory` und `packages/club-schedule` anpassen, soweit der Typecheck es verlangt
- [X] T006 `apps/api/src/services/personGroups.ts` (Zuordnungen laden und abbilden) und `requirePermissionInAnyScope` in `apps/api/src/auth.ts`, mit Tests

## Phase 2: US1 – mehrere Mannschaften (P1)

**Unabhängiger Test**: Person zwei Mannschaften zuordnen, sie steht in beiden Listen.

- [X] T007 [US1] API-Tests: Liste, Zählung, Einzelabruf, Zuordnen, Entfernen (Kadereintrag inaktiv, Punkte bleiben), Audit, negative Fälle je Rolle und Verein
- [X] T008 [US1] `apps/api/src/routes/personAssignments.ts`: Zuordnen und Entfernen; in `server` einhängen
- [X] T009 [US1] `apps/api/src/routes/directory.ts`, `apiMappers.ts`, `services/personRecord.ts`: Filter und Rechte über Zuordnungen, `PATCH` ohne Gruppe und mit `import_identity_required`
- [X] T010 [US1] `services/sharedAccount.ts` auf mehrere Gruppen erweitern, mit den Aufrufern `services/peopleList.ts` (`loadClubPeople`, `loadPeopleList`, `loadGroupSizes`) und `services/personAccess.ts`; Tests
- [X] T011 [US1] Einwilligungen nach research.md R5: `services/consent.ts` (`departmentOfDirectoryPerson`, `resolveConsentValidityMonths`) mit den Aufrufern `routes/consent.ts`, `consentRequests.ts`, `consentPublic.ts`; `dataSubjects.ts`; Tests
- [X] T012 [US1] `services/sync/people.ts`: Zuordnungen mit Quelle schreiben, Wechsel ersetzt nur die eigene; Tests
- [X] T013 [US1] `apps/web/app/components/PersonGroupsCard.vue` mit Test, Einbau auf der Personenseite, Zeile in `DESIGN.md`; `PersonDetailsCard.vue` ohne "Gehört zu"
- [X] T014 [US1] Übrige Oberfläche auf `assignments` bzw. `groups`: `pages/mitglieder/index.vue`, `konto/[id].vue`, `utils/peopleList.ts`, `utils/personConsent.ts`, `PersonConsentCard.vue`, `PersonAccessCard.vue`, `pages/einstellungen/datenschutz/anfragen/neu.vue`

## Phase 3: US3 – Trainer pflegt zentral (P2)

**Unabhängiger Test**: Als Trainer anlegen; für eine fremde Mannschaft abgelehnt.

- [X] T015 [US3] API-Tests: Anlegen und Zuordnen als Trainer (eigene, fremde, ohne Mannschaft), `409 person_exists` ohne weitere Angaben, `allowDuplicate`
- [X] T016 [US3] Doppelprüfung in `POST .../directory-people` (`routes/directory.ts`)
- [X] T017 [US3] `pages/mitglieder/neu.vue`: Hinweis mit "Trotzdem anlegen"

## Phase 4: Abschluss erster PR

- [X] T018 Befehle aus quickstart.md ausführen; Abnahme Punkte 1–4, 6, 7 in der laufenden App
- [X] T019 `/code-review`, Befunde beheben oder benennen; PR erst nach Freigabe durch den Betreiber

## Phase 5: US2 – PlayerBoard wählt nur aus (P1, zweiter PR)

**Unabhängiger Test**: Kaderseite ohne Formular für neue Personen; zentral angelegte Person aufnehmen.

- [X] T020 [US2] `apps/api/src/playerboard.routes.test.ts`: nur `directoryPersonId`, `409 person_not_in_team`, keine Personenfelder, Einladung ohne `email`, ausgetretene Person abgelehnt
- [X] T021 [US2] `packages/contracts/src/playerboard.ts` und `routes/playerboard/players.ts` nach contracts/api.md; Migration `2026123106_drop_playerboard_create_player.sql`
- [X] T022 [US2] `pages/playerboard/kader.vue`: Mehrfachauswahl aus Personen der Mannschaft, keine Personenfelder, Verweis "Person hinzufügen", ohne Adresse Verweis zur Person vor dem Einladen
- [X] T023 [US2] `pages/mitglieder/neu.vue`: Mannschaft aus der Adresse vorausgewählt, Rückweg nur über `von=kader`
- [X] T024 [US2] quickstart.md Punkt 5, alle Befehle, `/code-review`; PR erst nach Freigabe

## Danach

- [X] T025 specs/012 (Card Creator, vorher 009) im Branch `012-card-creator` auf Zuordnungen umstellen und Migrationsnummern hinter die neuen legen

## Abhängigkeiten

Phase 1 → 2 → 3 → 4 → 5. Die Migration (T003) und der Code aus Phase 2 gehen nur gemeinsam live, weil die alten Spalten entfallen.
