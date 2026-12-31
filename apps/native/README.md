# Versuch: Vereinsfunk als Tauri-App

Versuch zu [Plan 064](../../plans/064-trainingsmodul-und-native-app.md), Abschnitt „Vor Paket 1 zu klären“. Der Code ist nicht für `main` gedacht.

## Ergebnis unter Linux (2026-12-31)

Geprüft mit dem Release-Build in WebKitGTK 2.52 unter Xvfb gegen eine lokale Datenbank.

| Frage | Ergebnis |
| --- | --- |
| Läuft `apps/web` ohne Server-Rendering? | Ja. Start, Anmeldung, Mitglieder, Bildstil und Bildkomposition wurden geöffnet. |
| Bleibt man nach einem Neustart angemeldet? | Ja, die Sitzung liegt im `localStorage`. |
| Schlüsselspeicher (`keyring`) | Mit Schlüsselbund in Ordnung. Ohne (D-Bus nicht erreichbar) gibt es eine Fehlermeldung; dafür braucht es noch einen Ersatz. |
| WebGL2 und Web Worker | Vorhanden (unter Xvfb ohne Grafikkarte). |
| Matchspace-Viewer, Foto-Bearbeitung | Nicht geprüft, dafür fehlen Dienst und Szene bzw. ein Foto. |

Für Paket 1 zu lösen:

- **Cookies gehen unter `tauri://` verloren.** Gewählte Gruppe (`vf-scope-cookie`) und Vereinsfarben (`vf-brand`) müssen woanders gespeichert werden.
- **Der Anmeldelink öffnet den Browser.** Hier fügt man ihn als Ersatz in ein Feld ein; richtig wird es die Anmeldung per Code.
- **CORS:** Die API muss `tauri://localhost` und `http://tauri.localhost` erlauben (hier schon eingetragen).
- **Docker-Images und CI** sind mit dem neuen Paket `apps/native` noch nicht geprüft.
- Die Befehle in `tauri.conf.json` setzen Variablen in Unix-Schreibweise und laufen so nicht unter Windows.

## Ausprobieren auf Mac und iPhone

Diese Schritte sind noch auf keinem Mac gelaufen.

### Vorbereiten

- Xcode, Rust (`rustup`), Node, pnpm, Docker und CocoaPods
- `rustup target add aarch64-apple-ios aarch64-apple-ios-sim`
- Im Hauptverzeichnis: `pnpm install`, `pnpm build`, `pnpm db:start`
- `.env.example` nach `.env` und `apps/web/.env.example` nach `apps/web/.env` kopieren, die Schlüssel aus `pnpm exec supabase status -o env` eintragen
- API starten: `pnpm --filter @vereinsfunk/api dev`

### macOS

```bash
cd apps/native
pnpm tauri build --bundles app
open src-tauri/target/release/bundle/macos/Vereinsfunk.app
```

### iOS-Simulator

```bash
cd apps/native
pnpm tauri ios init
pnpm tauri ios build --debug --target aarch64-sim
xcrun simctl install booted <Pfad zur .app aus der Ausgabe>
```

### iPhone

- In `.env` und `apps/web/.env` statt `localhost` und `127.0.0.1` die Netzwerkadresse des Macs eintragen. `WEB_BASE_URL` kann bleiben, die App hat für CORS ihren eigenen Ursprung.
- `pnpm tauri ios build --debug --open` öffnet Xcode; dort unter „Signing“ die eigene Apple-ID wählen und auf dem Gerät starten.
- Ob iOS die unverschlüsselten Verbindungen ins lokale Netz zulässt, ist offen. Bitte notieren.

### Prüfliste

Bitte mit dem **Build** prüfen, nicht mit `tauri dev` (dort läuft die Seite unter `http://localhost` und verhält sich wie im Browser).

1. Die App startet und zeigt die Anmeldung.
2. Was steht unten bei „Schlüsselspeicher“?
3. Anmelden: `lena@example.local` eingeben, die Mail im lokalen Mail-Fänger öffnen (Adresse aus `supabase status`), den Link kopieren und in das Feld einfügen.
4. App ganz beenden und neu starten: noch angemeldet?
5. Oben eine Abteilung wählen, neu starten: bleibt sie gewählt? (Unter Linux vermutlich nicht.)
6. Unter Social Media, Einstellungen, Bildstil ein Foto laden und bearbeiten.
7. Falls ein Matchspace-Dienst läuft (`MATCHSPACE_URL`, `MATCHSPACE_SECRET`): ein Spiel öffnen und die 3D-Ansicht drehen.
