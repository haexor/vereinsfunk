# API

Alle Antworten 404, wenn die Person die Mannschaft oder das Spiel nicht sehen darf. Ist das Modul für eine berechtigte Person
abgeschaltet, 403 `module_disabled`.

| Aufruf | Antwort |
| --- | --- |
| `GET /v1/teams/:teamId/matchspace/games` | Spiele, neueste zuerst: `id`, `opponentName`, `playedOn`, `sceneCount` |
| `GET /v1/matchspace/games/:gameId` | Spiel mit Szenen: `id`, `matchMinute`, `title` |
| `GET /v1/matchspace/scenes/:sceneId/files` | `{ files: { name: signierteAdresse }, expiresAt }` |

## Skript zum Bereitstellen

`matchspace-publish <Szenenordner> --team <id> --opponent <name> --date <JJJJ-MM-TT> --minute <n> [--game <id>]`

`matchspace-publish --delete <gameId>`

Liest `SUPABASE_URL` und den Service-Schlüssel aus der Umgebung. Prüft `scene.json` vor dem Hochladen. Die Szene erscheint
erst, wenn alle Dateien oben sind.
