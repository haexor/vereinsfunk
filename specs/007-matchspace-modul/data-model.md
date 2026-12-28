# Data Model: Ausbaustufe 1

## Vereinsfunk

Keine neuen Tabellen. Modul `matchspace` und die Rechte `view`, `manage`, `delete` für Vereinsleitung, Abteilungsleitung und
Trainer, `view` für Spieler. `manage` und `delete` werden in dieser Stufe noch nicht benutzt.

## Matchspace-Dienst

| Ding | Felder |
| --- | --- |
| Spiel | `id`, `teamId` (aus Vereinsfunk, genau eine Mannschaft), `opponentName`, `playedOn` (nur Beschriftung, FR-010) |
| Szene | `id`, `gameId`, `matchMinute`, `title` optional |
| Figur | je Spieler und Spiel, Detailstufen einzeln abrufbar |
| Bewegung | je Szene in Abschnitten, je Abschnitt alle Figuren |

Das genaue Dateiformat beschreibt die Spezifikation im Matchspace-Repository.
