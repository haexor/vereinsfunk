# API

## Vereinsfunk

`POST /v1/teams/:teamId/matchspace/access` -> `{ token, expiresAt, baseUrl }`

404, wenn die Person die Mannschaft nicht sehen darf; 403 `module_disabled`, wenn das Modul für eine berechtigte Person
abgeschaltet ist.

## Matchspace-Dienst (`Authorization: Bearer <Marke>`)

| Aufruf | Antwort |
| --- | --- |
| `GET /games` | Spiele der Mannschaft aus der Marke |
| `GET /games/:gameId` | Spiel mit Szenen |
| `GET /scenes/:sceneId/...` | Szenenbeschreibung, Figuren je Detailstufe, Bewegung je Abschnitt |

Ungültige oder abgelaufene Marke: 401. Fremde Mannschaft: 404. Fertige Szenen legt der Betreiber direkt auf dem Server an.
