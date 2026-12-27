# Data Model: Ausbaustufe 1

## matchspace_games

| Feld | Regel |
| --- | --- |
| `id` | uuid |
| `organization_id`, `department_id`, `team_id` | Pflicht; genau eine Mannschaft (FR-004) |
| `fixture_id` | optional, Bezug zum Kalender |
| `opponent_name`, `played_on` | Pflicht, nur Beschriftung (FR-010) |
| `created_at` | |

## matchspace_scenes

| Feld | Regel |
| --- | --- |
| `id` | uuid |
| `game_id` | Pflicht, Löschen des Spiels löscht die Szenen |
| `match_minute` | ganze Zahl ab 0 |
| `title` | optional |
| `files` | Namen der Dateien im Bucket, nur `[A-Za-z0-9._-]` |

Bucket `matchspace-scenes`: privat, Pfad `{organization}/{team}/{scene}/{datei}`, höchstens 50 MiB je Datei.

Lesen (RLS): Modul an der Mannschaft wirksam und `matchspace.view`. Schreiben: nur Service-Rolle.

Rechte: `view`, `manage`, `delete` für Vereinsleitung, Abteilungsleitung und Trainer; `view` für Spieler. `manage` und
`delete` werden in dieser Stufe noch nicht benutzt.
