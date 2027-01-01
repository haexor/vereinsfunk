# ADR-017: Die App ist eine Tauri-Hülle um dieselbe Oberfläche

Status: angenommen (2027-01-01)

## Kontext

Die Leute wollen Vereinsfunk installieren, angemeldet bleiben und Trainings später auch ohne Netz
öffnen. Der Browser bleibt daneben bestehen.

## Entscheidung

- `apps/native` (Tauri 2) enthält die Dateien von `apps/web`, gebaut ohne Server. Es gibt keine zweite
  Oberfläche. Nur `apps/web/app/utils/nativeApp.ts` spricht mit Tauri.
- Was das Gerät behalten soll, liegt in einer SQLite-Datei ohne Verschlüsselung. Nur der Rust-Kern
  öffnet sie, die Oberfläche kann kein SQL ausführen.
- Das Erneuerungstoken liegt im Schlüsselspeicher des Systems, nie in der Datei.
- Die Datei ist eine Kopie dessen, was die Person sehen darf. Supabase bleibt die Quelle; Geräte
  gleichen sich nicht untereinander ab.
- Wer einen Kanal aus der App verbindet, stimmt im Browser zu und überträgt einen sechsstelligen Code.

## Folgen

- Wer die Datei kopiert, kann lesen, was darin steht, sich aber nicht anmelden.
- Ohne Schlüsselspeicher (manche Linux-Systeme) gilt die Anmeldung nur bis zum Beenden.
- Installierte Apps sind älter als die API. Regeln dazu: `docs/operations/app-release.md`.
- Adressen von API, Supabase und Matchspace stehen fest im Paket. Ein Umzug braucht eine neue Version.

Einzelheiten: `specs/011-app-shell/research.md`.
