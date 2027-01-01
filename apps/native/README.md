# Vereinsfunk als App

Tauri-Hülle um `apps/web`. Aufbau und Gründe: [ADR-017](../../docs/adr/ADR-017-native-app.md), Regeln für ältere Versionen: [app-release.md](../../docs/operations/app-release.md).

## Bauen

Voraussetzung: Node und pnpm wie im Hauptverzeichnis, dazu Rust über `rustup`. Unter Linux außerdem (Debian, Ubuntu):

```bash
sudo apt install libwebkit2gtk-4.1-dev libdbus-1-dev librsvg2-dev patchelf
```

Diese Variablen müssen gesetzt sein, sie landen fest im Paket:

| Variable | Inhalt |
|---|---|
| `NUXT_PUBLIC_API_BASE` | Adresse der API |
| `NUXT_PUBLIC_SUPABASE_URL`, `NUXT_PUBLIC_SUPABASE_ANON_KEY` | wie in `apps/web/.env` |
| `NUXT_PUBLIC_WEB_BASE_URL` | Adresse der Browser-Version |
| `MATCHSPACE_URL` | optional, für die Spielansicht |

```bash
pnpm install
pnpm --filter "@vereinsfunk/web^..." build
pnpm --filter @vereinsfunk/native tauri build
```

Beim ersten Build wird das Modell zum Freistellen von Kartenfotos (26 MB) geladen; Adresse und Prüfsumme stehen im Dockerfile der Web-App.

Die Pakete liegen danach unter `src-tauri/target/release/bundle`. `tauri build --no-bundle` baut nur das Programm und geht schneller.

Immer mit dem Build prüfen, nicht mit `tauri dev`: Dort läuft die Seite unter `http://localhost` und verhält sich wie im Browser.

## Testen

```bash
pnpm --filter @vereinsfunk/native test
cargo fmt --manifest-path apps/native/src-tauri/Cargo.toml --check && cargo clippy --manifest-path apps/native/src-tauri/Cargo.toml --all-targets -- -D warnings && cargo test --manifest-path apps/native/src-tauri/Cargo.toml
```

`cargo test real_keystore -- --ignored` benutzt den echten Schlüsselspeicher und löscht dort den Eintrag der App. Wer angemeldet ist, muss sich danach neu anmelden.

**Bekannte Lücke:** Die Spielansicht (Matchspace) lädt in der App noch nicht, weil ihr Dienst nur die Web-Adresse als Ursprung erlaubt.

Die Prüfliste zum Durchklicken steht in [quickstart.md](../../specs/011-app-shell/quickstart.md), Abschnitt 3.

## Mac und iPhone

Noch auf keinem Mac gelaufen. Der Schlüsselspeicher ist für iPhone und Android noch nicht angebunden.

Vorbereiten: Xcode, CocoaPods, `rustup target add aarch64-apple-ios aarch64-apple-ios-sim`, lokale Datenbank und API wie im [README](../../README.md) beschrieben.

```bash
cd apps/native
pnpm tauri build --bundles app                          # Mac
pnpm tauri ios init                                     # einmalig
pnpm tauri ios build --debug --target aarch64-sim       # Simulator
pnpm tauri ios build --debug --open                     # iPhone, öffnet Xcode
```

- Die Code-Mail liegt lokal im Mail-Fänger; `supabase status` nennt die Adresse.
- Am iPhone statt `localhost` die Netzwerkadresse des Macs eintragen. Ob iOS unverschlüsselte Verbindungen ins lokale Netz zulässt, ist offen.
- Bitte notieren: Startet die App? Bleibt man nach dem Beenden angemeldet? Bleibt die gewählte Mannschaft?
