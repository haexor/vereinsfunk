# Contracts: Oberfläche und App-Rahmen

`isNativeApp()` erkennt die App. Nur `apps/web/app/utils/nativeApp.ts` spricht mit Tauri.

## Rust-Befehle

| Befehl | Ergebnis |
|---|---|
| `device_values_load()` | `Record<string, string>` |
| `device_value_set(key, value)` | leer; Fehler `storage_failed` |
| `device_value_remove(key)` | leer, auch wenn es den Eintrag nicht gab |
| `device_values_clear()` | leert alle Tabellen |
| `session_token_read()` | Token oder `null`; Fehler `unavailable` ohne Schlüsselspeicher |
| `session_token_write(token)` | leer; Fehler `unavailable` |
| `session_token_clear()` | leer, auch wenn nichts gespeichert war |

Die Oberfläche kann kein SQL ausführen und im Schlüsselspeicher nur diesen einen Eintrag erreichen. Werte und Token stehen nie in Logs oder Fehlermeldungen.

## Berechtigungen

- `opener`: nur `https:`, `mailto:` und `tel:`.
- `updater`, `single-instance`: nur Desktop.
- Kein Zugriff auf Dateien, Shell oder andere Fenster.
- CSP: Skripte nur aus der App (dazu WebAssembly und Worker für Bildbearbeitung und Matchspace), Verbindungen nur zur API, zu Supabase und zu Matchspace.

## Build

| Variable | Zweck |
|---|---|
| `VEREINSFUNK_APP_BUILD=true` | Build ohne Server |
| `NUXT_PUBLIC_WEB_BASE_URL` | Adresse der Browser-Version für Mail-Links und öffentliche Seiten |
| `NUXT_PUBLIC_API_BASE`, `NUXT_PUBLIC_SUPABASE_URL`, `NUXT_PUBLIC_SUPABASE_ANON_KEY` | wie im Web, hier fest im Paket |
| `NUXT_PUBLIC_DEMO_EMAIL` | Adresse des Demo-Kontos für Store-Prüfer, sonst leer |

Die Variablen setzt ein Node-Skript, damit der Build auch unter Windows läuft.
