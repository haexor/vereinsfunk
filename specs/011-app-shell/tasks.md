# Tasks: Vereinsfunk als installierbare App

**Input**: [spec.md](spec.md), [plan.md](plan.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/api.md](contracts/api.md), [contracts/native.md](contracts/native.md)

Tests stehen vor dem Code, den sie prüfen. Die Reihenfolge folgt der Lieferung in plan.md, nicht der Priorität: Kontolöschung und Code-Anmeldung nützen schon ohne App und sind Voraussetzung für die Stores. Jede Phase ab 1 endet mit einem eigenen PR.

## Phase 1: US4 – Konto löschen (P2, PR 1)

**Unabhängiger Test**: quickstart.md, Abschnitt 1.

- [X] T001 [US4] `supabase/tests/account_deletion.test.sql`: jedes Hindernis (`last_owner`, `responsible_person`, `editorial_responsible`, `platform_admin`); Mitgliedschaften aller Ebenen, eigene Prüfer- und Vertrauenseinträge und `directory_people.profile_id` entfernt; Person, Beiträge und Freigaben unverändert; je Verein ein `audit_events`-Eintrag mit leerem `metadata`; zweiter Aufruf ohne Wirkung; `authenticated` darf keine der Funktionen aufrufen; ein gelöschtes Konto bekommt keine Mitgliedschaft und ändert sein Profil nicht; fremde Vereine unberührt
- [X] T002 [US4] `supabase/migrations/<neu>_account_deletion.sql`: `profiles.deleted_at timestamptz null`, `account_deletion_blockers(uuid)`, `delete_account(uuid, uuid)`, Trigger `reject_deleted_account`, `profiles_update_self` mit `deleted_at is null`
- [X] T003 [P] [US4] `packages/contracts/src/account.ts` mit Test: `AccountDeletionBlockersSchema`, `reason` ist `last_owner` | `responsible_person` | `editorial_responsible` | `platform_admin`; in `index.ts` ausgeben
- [X] T004 [US4] `apps/api/src/account.routes.test.ts`: `GET /v1/me/account-deletion`, `DELETE /v1/me/account` mit 204, 401, 409 samt `blockers`, 429, 502 bei Fehler des Auth-Dienstes und erfolgreichem zweitem Versuch; das Konto kommt nur aus dem Token
- [X] T005 [US4] `apps/api/src/services/accountDeletion.ts` und `apps/api/src/routes/account.ts` nach contracts/api.md, in `apps/api/src/app.ts` einhängen
- [X] T006 [US4] `signOut` in `apps/web/app/composables/useSession.ts` erweitern: auch Entwürfe und Ansichtseinstellungen löschen, mit und ohne erreichbaren Dienst; Aufrufer `UserMenu.vue` prüfen; Test in `useSession.test.ts`
- [X] T007 [US4] `apps/web/app/components/AccountDeletionCard.vue` mit Test und Zeile in `DESIGN.md`: sagt, was verschwindet und was beim Verein bleibt (auch bei einem Konto, das mehrere Personen teilen), Hindernisse mit nächstem Schritt, Bestätigung über `confirmAction()`, bei 502 „Erneut versuchen“
- [X] T008 [US4] Karte in `apps/web/app/pages/profil.vue`; öffentliche Seite `apps/web/app/pages/konto-loeschen.vue` mit Name der App und den Schritten, angemeldet mit derselben Karte (ohne Verein ist das Profil nicht erreichbar); Pfad in `apps/web/app/middleware/auth.global.ts` samt Test freigeben
- [X] T009 [US4] Prüfbefehle und quickstart.md Abschnitt 1 in der laufenden App; `/code-review`; PR

## Phase 2: US1 – Anmelden mit Code (P1, PR 2)

**Unabhängiger Test**: quickstart.md, Abschnitt 2, im Browser.

- [X] T010 [P] [US1] `apps/web/public/email-templates/magic-link.html` und `confirmation.html`: `{{ .Token }}` gut lesbar neben dem Link; Test, dass beide Vorlagen Code und Link enthalten
- [X] T011 [US1] `apps/web/app/components/EmailCodeForm.vue` mit Test und Zeile in `DESIGN.md`: 6 bis 10 Ziffern, Leerzeichen erlaubt, `autocomplete="one-time-code"`, eine Meldung für falsch und abgelaufen, „Neuen Code schicken“, Mail-Limit
- [X] T012 [US1] Code-Schritt in `apps/web/app/pages/anmelden.vue` und `registrieren.vue` (`verifyOtp`, `type: 'email'`), danach das sichere Ziel neu laden; dieselbe Anzeige ohne Konto; Einladungsziel bleibt erhalten; Tests
- [X] T013 [US1] `apps/web/app/utils/webUrl.ts` mit Test und `NUXT_PUBLIC_WEB_BASE_URL` in `nuxt.config.ts` und `.env.example` (ohne Angabe der eigene Ursprung); Aufrufer umstellen: `anmelden.vue`, `registrieren.vue`, `playerboard/einstellungen.vue`, `playerboard/trainings/index.vue`
- [X] T014 [US1] Prüfbefehle und quickstart.md Abschnitt 2; `/code-review`; PR
- [ ] T015 [US1] Nach dem Ausrollen: `GOTRUE_MAILER_OTP_LENGTH: 8` in der Ansible-Rolle `vereinsfunk-supabase` (eigener PR dort, Playbook-Lauf durch den Betreiber), danach eine echte Mail prüfen

## Phase 3: Grundlage der App (blockiert Phase 4 bis 7, PR 3)

- [X] T016 Rahmen aus `spike/tauri-shell` nach `apps/native` übernehmen, ohne `keystore_check` und ohne das Link-Feld in `anmelden.vue`: `package.json`, `README.md`, `src-tauri/`, ESLint-Ausnahmen, `ssr` über `VEREINSFUNK_APP_BUILD` in `apps/web/nuxt.config.ts`; Node-Skript für die Build-Variablen
- [X] T017 Matchspace-Szene, Bildbearbeitung und Foto-Upload im Rahmen unter Linux öffnen; Ergebnis in research.md; geht etwas nicht, vor T018 mit dem Betreiber klären
- [ ] T018 CSP und Berechtigungen nach contracts/native.md in `apps/native/src-tauri/tauri.conf.json` und `capabilities/default.json`, mit Skripten aus der App, WebAssembly und Workern; nur genannte Verbindungen
- [ ] T019 [P] `apps/native/src-tauri/src/store.rs` und `store_migrations.rs` mit Rust-Tests: `device_values` (`key text primary key`, `value text not null`), `PRAGMA user_version`, `secure_delete`, beschädigte Datei neu anlegen
- [X] T020 [P] `apps/native/src-tauri/src/session_token.rs` mit Tests gegen einen Ersatzspeicher: ein fester Eintrag, `unavailable`, Löschen ohne Eintrag
- [X] T021 `commands.rs` und `lib.rs` nach contracts/native.md, Plugins `opener` und `single-instance`; Werte erscheinen in keiner Fehlermeldung
- [X] T022 [P] CORS in `apps/api/src/app.ts`: `tauri://localhost` und `http://tauri.localhost`; Test für erlaubte und fremde Ursprünge
- [X] T023 [P] `packages/contracts/src/appVersion.ts`, `apps/api/src/routes/appVersion.ts` (`GET /v1/app-version`, öffentlich) mit Tests, in `app.ts` einhängen
- [X] T024 `apps/web/app/utils/nativeApp.ts` als einzige Stelle mit `@tauri-apps/api`; Wächtertest gegen weitere Importe

## Phase 4: US1 – Angemeldet bleiben (P1, PR 3)

**Unabhängiger Test**: quickstart.md, Abschnitt 3, Punkte 1, 3 und 6 bis 9.

- [X] T025 [US1] `apps/web/app/utils/deviceStorage.ts`, `plugins/00.deviceStorage.client.ts` und `composables/useDeviceState.ts` mit Tests: App nutzt SQLite, Browser Cookie und `localStorage`; Zod beim Lesen
- [X] T026 [US1] Aufrufer umstellen: `useScope.ts`, `plugins/scope-cookie-sync.client.ts`, `useBrands.ts`, `PostComposer.vue`, `PostStarters.vue`, `utils/playerboardVeoPlayers.ts`; vorhandene Tests bleiben grün
- [X] T027 [US1] `apps/web/app/utils/nativeSession.ts` mit Tests: Start mit Token, neues Token bei jedem Auth-Ereignis sichern, Netzfehler behält das Token, Ablehnung löscht es, `unavailable`
- [X] T028 [US1] `apps/web/app/plugins/supabase.client.ts`: in der App ohne `localStorage`, über `nativeSession`; im Browser unverändert
- [X] T029 [US1] `signOut`: in der App zusätzlich SQLite und Schlüsselspeicher leeren, auch ohne Netz; Hinweis ohne Schlüsselspeicher auf `anmelden.vue`; Tests

## Phase 5: US2 – Heutiger Funktionsstand (P1, PR 3)

**Unabhängiger Test**: quickstart.md, Abschnitt 3, Punkte 2, 4 und 5.

- [X] T030 [US2] `apps/web/app/plugins/externalLinks.client.ts` mit Tests: fremde Adressen, `window.open` und öffentliche eigene Seiten im Browser des Geräts, geschützte eigene Seiten in der App, nur `https`, `mailto`, `tel`
- [X] T031 [US2] `apps/web/app/composables/useAppStart.ts` und `components/AppStartNotice.vue` mit Tests und Zeile in `DESIGN.md`: „Keine Verbindung“ mit „Erneut versuchen“, „Version zu alt“ mit dem Weg zum Update; ein Fehler von `/v1/app-version` hält den Start nicht auf
- [X] T032 [US2] API-Tests: `client=app` führt bei Erfolg und Fehler auf `/zurueck-zur-app`, ohne Angabe wie bisher; `POST /v1/oauth-pending/claim` liefert nur eigene, nicht abgelaufene Verbindungen mit passendem Code und Recht im Geltungsbereich
- [X] T033 [US2] `supabase/migrations/<neu>_oauth_started_in_app.sql` (`started_in_app boolean not null default false`, `return_code`) und `apps/api/src/routes/channelOAuth.ts` nach contracts/api.md; wird die Datei zu groß, die Rückwege in ein eigenes Modul ziehen
- [X] T034 [US2] `apps/web/app/composables/useChannels.ts`, Seite `kanaele` und öffentliche Seite `pages/zurueck-zur-app.vue`: Browser öffnen, Code eingeben, „Fertig, weiter“, Kontoauswahl in der App; Tests
- [X] T035 [US2] Test in `packages/contracts`: Antwort-Schemas von Sitzung, Profil und Start nehmen unbekannte Felder hin; Regeln für ältere Apps in `docs/operations/app-release.md`
- [X] T036 [P] [US2] `.github/workflows/app-check.yml`: Rust-Lint und -Tests, App-Build für Linux und Windows bei Änderungen an der App; Docker-Images von web, api und worker mit dem neuen Paket bauen
- [X] T037 [US2] `docs/adr/ADR-017-native-app.md`: SQLite ohne Verschlüsselung, Token im Schlüsselspeicher, kein Abgleich zwischen Geräten
- [ ] T038 [US2] Prüfbefehle und quickstart.md Abschnitt 3 unter Linux und Windows; `/code-review`; PR

## Phase 6: US3 – Aktuell bleiben (P2, PR 4)

**Unabhängiger Test**: quickstart.md, Abschnitt 4.

- [ ] T039 [US3] Update-Schlüssel erzeugt der Betreiber, sichert ihn außerhalb der CI und hinterlegt ihn als Geheimnis; Ablauf in `docs/operations/app-release.md`
- [ ] T040 [US3] Plugin `updater` in `apps/native/src-tauri` (nur Desktop) mit öffentlichem Schlüssel und `latest.json`
- [ ] T041 [US3] `apps/web/app/components/AppUpdateNotice.vue` mit Test und Zeile in `DESIGN.md`: „Neu starten“ und „Später“; ein fehlgeschlagenes Update stört nicht
- [ ] T042 [US3] `.github/workflows/app-release.yml` für Tags `app-v*`: Tag liegt auf `main` und passt zur Version, Windows-Installer und AppImage, erst Vorabversion, dann freigeben
- [ ] T043 [US3] Öffentliche Seite `apps/web/app/pages/app.vue`: Downloads, Erklärung der Windows-Warnung; Pfad in `auth.global.ts` samt Test freigeben; Verweis im Konto-Menü `UserMenu.vue`
- [ ] T044 [US3] quickstart.md Abschnitt 4 mit zwei Testversionen; `/code-review`; PR

## Phase 7: Android (US1 bis US3, PR 5)

- [ ] T045 [US1] `apps/native/src-tauri/plugins/vereinsfunk-android`: Token im Android Keystore; auf einem echten Gerät prüfen, bevor es weitergeht; Ausweg in research.md
- [ ] T046 [US1] `apps/native/src-tauri/gen/android` einchecken: API 26, `allowBackup=false`, Release-Signatur
- [ ] T047 [US2] Kamera, Dateiauswahl, Zurück-Taste, Tastatur und Ränder auf dem Gerät; quickstart.md Abschnitt 3; Startzeit messen (SC-004)
- [ ] T048 [US1] Demo-Zugang: `NUXT_PUBLIC_DEMO_EMAIL` im Code-Schritt von `anmelden.vue`, Tests, dass jede andere Adresse nur den Code kennt; Demo-Verein ohne echte Daten und Kanäle anlegen (Betreiber)
- [ ] T049 [US3] `app-release.yml`: AAB bauen und in getrenntem Job signieren; Play-Verweis auf `/app`
- [ ] T050 [US3] `/code-review`; PR; Entwicklerkonto, Datenschutzangaben und Einreichung durch den Betreiber

## Phase 8: macOS und iPhone (zweite Auslieferung)

- [ ] T051 Ergebnisse des Kollegen aus `apps/native/README.md` in research.md; danach eigene Aufgabenliste (Schlüsselbund, TestFlight, Notarisierung, App-Prüfung)

## Abhängigkeiten

- Phase 1 und 2 sind voneinander unabhängig. Phase 3 braucht Phase 2 (Code-Anmeldung, `webUrl`), T029 braucht T006.
- Phase 4 vor Phase 5, Phase 6 und 7 nach Phase 5. T023 vor T031, T032 vor T033 vor T034.
- Vor Phase 7 braucht der Store Phase 1.

## Parallel möglich

- T003 neben T001 und T002; T010 neben T011; T019, T020, T022 und T023 nebeneinander nach T016; T036 neben T032 bis T034.

## Umsetzung

Der erste nutzbare Stand ist nach Phase 1 im Browser da, die erste App nach Phase 5 (PR 3). Ein Merge auf `main` geht automatisch live, deshalb bleibt jeder PR für sich lauffähig.
