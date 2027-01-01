# Implementation Plan: Vereinsfunk als installierbare App

**Branch**: `011-app-shell` | **Date**: 2026-12-31 | **Spec**: [spec.md](spec.md)

## Summary

Ein Tauri-Rahmen (`apps/native`) liefert dieselbe Oberfläche (`apps/web`) ohne Server aus. Dafür kommen Code-Anmeldung und Kontolöschung in die Web-App, die auch im Browser gelten. Der Unterbau folgt haex-vault: Rust-Kern und eine SQLite-Datei (unverschlüsselt) für das, was auf dem Gerät liegt. Das Anmeldetoken liegt getrennt im Schlüsselspeicher des Betriebssystems. Supabase bleibt die Quelle. Zuerst Linux und Windows, dann Android, später macOS und iPhone. Entscheidungen und Messungen: [research.md](research.md).

## Technical Context

- **Bestand**: TypeScript strict, Nuxt 4, Fastify, Supabase (Postgres, RLS, GoTrue 2.194), Zod, vitest, pgTAP.
- **Neu**: Rust, Tauri 2 mit den Plugins `opener`, `updater` und `single-instance` (beide nur Desktop), `rusqlite` mit mitgelieferter SQLite, `keyring` (Desktop). In `apps/web` nur `@tauri-apps/api`, erst in der App geladen.
- **Ziele**: Windows 10/11 x64, Linux x64 (AppImage), Android ab API 26 wie haex-vault. Zweite Auslieferung: macOS, iOS.
- **Leistung**: erste Seite in 3 Sekunden auf einem durchschnittlichen Telefon (SC-004).
- **Randbedingung**: Die installierte Oberfläche ist älter als die API. Jede API-Änderung muss die älteste unterstützte Version weiter bedienen.

## Constitution Check

| Regel | Stand |
|---|---|
| Lesen über RLS, Service Role nur in API und Workern | erfüllt; die App enthält nur den öffentlichen Schlüssel |
| Neue exponierte Tabellen mit RLS und Isolationstests | keine neue Tabelle; neue Spalten und Regeln werden positiv und negativ getestet |
| Externe Aktionen idempotent und auditiert | Kontolöschung wiederholbar, ein Eintrag je Verein ohne gelöschte Angaben |
| Keine Schlüssel im Repository | Update- und Android-Schlüssel liegen nur als CI-Geheimnisse |
| Zod an Systemgrenzen, Dateien ≤ 500 Zeilen, Tests in eigenen Dateien | erfüllt; neue Routen in eigenen Dateien |
| Neue Abhängigkeiten nur, wenn nötig | nötig: Browserfunktionen decken Schlüsselspeicher, Updates und externe Verweise nicht ab |
| Migration und Wiederherstellung | nur vorwärts, additive Spalten; eine Kontolöschung ist gewollt nicht umkehrbar |

Nach dem Entwurf erneut geprüft: keine Abweichung.

## Lieferung

Jeder Schritt ist ein eigener PR mit Review vorab. Ein Merge auf `main` geht automatisch live. 1 und 2 nützen auch ohne App.

1. **Konto löschen**: Migration, API, Karte im Profil, öffentliche Seite `/konto-loeschen`.
2. **Anmelden mit Code**: Mail-Vorlagen mit Code, Code-Schritt auf `/anmelden` und `/registrieren`. Danach im Ansible-Repository acht statt sechs Ziffern.
3. **App für Linux und Windows**: `apps/native`, SQLite, Token im Schlüsselspeicher, Gerätespeicher statt Cookies und `localStorage`, externe Verweise, Kanal verbinden aus der App, Start ohne Netz, Versionsprüfung, CI-Build.
4. **Auslieferung Desktop**: Release-Workflow, Updates, Seite `/app` mit Downloads.
5. **Android**: Plugin-Crate mit Schlüsselspeicher, Signatur, Play Store, Demo-Zugang.
6. **macOS und iPhone** (zweite Auslieferung): eigene Aufgabenliste nach den Ergebnissen auf Mac und iPhone.

## Project Structure

```text
supabase/migrations/<neu>_account_deletion.sql
supabase/tests/account_deletion.test.sql
packages/contracts/src/{account,appVersion}.ts
apps/api/src/routes/{account,appVersion}.ts
apps/api/src/services/accountDeletion.ts
apps/api/src/routes/channelOAuth.ts            # Rückweg in die App
apps/web/app/plugins/supabase.client.ts        # Sitzung in der App
apps/web/app/plugins/externalLinks.client.ts
apps/web/app/composables/{useDeviceState,useAppStart}.ts
apps/web/app/plugins/00.deviceStorage.client.ts
apps/web/app/utils/{nativeApp,deviceStorage,nativeSession,webUrl}.ts
apps/web/app/components/{EmailCodeForm,AccountDeletionCard,AppStartNotice,AppUpdateNotice}.vue
apps/web/app/pages/{app,konto-loeschen,zurueck-zur-app}.vue
apps/web/public/email-templates/{magic-link,confirmation}.html
apps/native/{package.json,README.md}
apps/native/src-tauri/src/{lib,store,store_migrations,session_token,commands}.rs
apps/native/src-tauri/plugins/vereinsfunk-android/   # Schritt 5
apps/native/src-tauri/gen/android/                   # eingecheckt, Schritt 5
.github/workflows/{app-check,app-release}.yml
docs/adr/ADR-017-native-app.md
docs/operations/app-release.md
```

## Reuse

**Reused as it is**

- `createAuthGuards().requireAuth` (apps/api/src/auth.ts:230), `createRateLimiter` (apps/api/src/routes/shared.ts), `createApiClient` (apps/web/app/utils/apiClient.ts), `useAuthHeader`
- `resolveSafeRedirect` (apps/web/app/utils/safeRedirect.ts), `refreshSession` (apps/web/app/composables/useSession.ts), `clearLogoCache` (apps/web/app/utils/logoCache.ts)
- `confirmAction` (apps/web/app/utils/confirmAction.ts)
- `GET /v1/oauth-pending/:id` und `/select` (apps/api/src/routes/channelOAuth.ts)
- Trigger `organization_memberships_protect_last_owner`
- Rahmen und Symbole aus dem Branch `spike/tauri-shell`; als Vorlage für getrenntes Bauen und Signieren die Release-Workflows aus haex-vault

**Extended**

- `signOut` (apps/web/app/composables/useSession.ts:146): leert in der App SQLite und Schlüsselspeicher, im Browser auch Entwürfe und Ansichtseinstellungen; Aufrufer `UserMenu.vue` und die Kontolöschung.
- `useCookie('vf-scope-cookie')` (useScope.ts, plugins/scope-cookie-sync.client.ts) und `useCookie('vf-brand')` (useBrands.ts:25): laufen über `useDeviceState`; im Browser bleibt es beim Cookie.
- `plugins/supabase.client.ts`: In der App bleibt die Sitzung im Arbeitsspeicher, `nativeSession` hält das Erneuerungstoken im Schlüsselspeicher.
- Direkte Zugriffe auf `localStorage` (PostComposer.vue, PostStarters.vue, useBrands.ts, playerboardVeoPlayers.ts): laufen über `deviceStorage`.
- CORS in `apps/api/src/app.ts:385`: zwei feste Ursprünge der App zusätzlich.
- `GET /v1/channels/connect/:platform/start` und `callback`: Angabe, ob die App gestartet hat; Aufrufer `useChannels.ts`.
- `anmelden.vue`, `registrieren.vue`: nach dem Absenden folgt der Code-Schritt.
- Stellen mit `window.location.origin` für öffentliche Adressen (anmelden.vue, registrieren.vue, playerboard/einstellungen.vue:162, playerboard/trainings/index.vue:64): nutzen `webUrl`.
- RLS-Regel `profiles_update_self`: gilt nicht für gelöschte Konten.

**New**

- `public.delete_account(uuid)`, `services/accountDeletion.ts`, `routes/account.ts`. Verworfen: `DELETE /v1/memberships/:id` (eine Mitgliedschaft, Rechte eines Admins), `routes/dataSubjects.ts` (löscht Personen des Vereins, nicht Konten), `routes/directory.ts` (Dateigröße, anderes Thema).
- `deviceStorage`, `nativeSession`, `nativeApp`, Rust-Module `store` und `session_token`. In Vereinsfunk gibt es keinen Kandidaten. In haex-vault geprüft: `haex-crdt` (siehe research.md 10) und der Umgang mit Einstellungen, der an dessen Tresor hängt.
- `useDeviceState`. Verworfen: `useCookie` allein, weil Cookies in der App den Neustart nicht überdauern.
- `routes/appVersion.ts`. Verworfen: `/health` (Betriebsprüfung mit festem Vertrag).
- `POST /v1/oauth-pending/claim` (Verbindung mit dem Code aus dem Browser abholen). Verworfen: Abfrage ohne Code und Rücksprung über ein eigenes Adressschema, siehe research.md.

## UI Building Blocks

**Reused**: Layout `auth`, `PageHeader`, `ConfirmDialog` (über `confirmAction()`), `ShadcnButton`, `UiInput`, `.card`.

**Extended**

- Seite `profil`: bekommt unten `AccountDeletionCard`.
- Seite `kanaele`: In der App steht während des Verbindens „Weiter im Browser“ mit Feld für den Code und „Fertig, weiter“.

**New** (je eine Zeile in DESIGN.md)

- `EmailCodeForm`: Code aus der Mail eingeben, mit „Neuen Code schicken“. Von Anmeldung und Registrierung genutzt; kein vorhandener Baustein nimmt einen Code an.
- `AccountDeletionCard`: sagt, was verschwindet und was beim Verein bleibt; Hindernisse stehen als Liste mit dem nächsten Schritt statt des Knopfs.
- `AppStartNotice`: ganze Fläche für „Keine Verbindung“ und „Version zu alt“, mit einer Aktion. `EmptyState` ist laut DESIGN.md nie für Ladefehler da.
- `AppUpdateNotice`: ruhige Zeile „Neue Version bereit“ mit „Neu starten“ und „Später“.

## Risiken

- **Alte App, neue API**: `docs/operations/app-release.md` hält fest: Felder nur ergänzen, Pfade nicht umdeuten, Antworten nicht streng prüfen. Vor einem Bruch wird die Mindestversion angehoben. Ein Test prüft, dass die Antwort-Schemas von Anmeldung und Start unbekannte Felder hinnehmen.
- **Android-Schlüsselspeicher**: haex-vault nutzt keinen, hier gibt es also keine fertige Vorlage. Erste Aufgabe in Schritt 5, auf einem echten Gerät.
- **Matchspace-Viewer und Bildbearbeitung in den WebViews**: Prüfung am Anfang von Schritt 3, vor allem unter Linux.
- **Verlorener Update-Schlüssel**: Installierte Desktop-Apps nehmen dann kein Update mehr an. Der Betreiber sichert ihn außerhalb der CI.
- **Play Store**: Prüfung und ein möglicher 14-Tage-Test mit 12 Personen verzögern Schritt 5; das Konto früh anlegen.
