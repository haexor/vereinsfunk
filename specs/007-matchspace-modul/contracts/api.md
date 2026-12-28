# API

## Vereinsfunk

`POST /v1/teams/:teamId/matchspace/access` -> `{ token, expiresInSeconds, baseUrl }` (Restlaufzeit ab Empfang, damit eine falsch gehende Geräteuhr nicht stört)

404, wenn die Person die Mannschaft nicht sehen darf; 403 `module_disabled`, wenn das Modul für eine berechtigte Person
abgeschaltet ist.

Marke: `base64url(JSON {"team": <teamId>, "exp": <Unixzeit in Sekunden>})`, ein Punkt, `base64url(HMAC-SHA256 über den ersten
Teil)`, ohne Füllzeichen. Das Geheimnis hat mindestens 32 Bytes. `baseUrl` ist die Adresse des Matchspace-Dienstes.

## Matchspace-Dienst (`Authorization: Bearer <Marke>`)

| Aufruf | Antwort |
| --- | --- |
| `GET /games` | Spiele der Mannschaft aus der Marke |
| `GET /games/:gameId` | Spiel mit Szenen |
| `GET /scenes/:sceneId/...` | Szenenbeschreibung, Figuren je Detailstufe, Bewegung je Abschnitt |

Ungültige oder abgelaufene Marke: 401. Fremde Mannschaft: 404. Fertige Szenen legt der Betreiber direkt auf dem Server an.
