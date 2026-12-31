# Contracts: API

Fehler haben wie bisher die Form `{ error, correlationId }`. Schemas liegen in `packages/contracts`.

## `GET /v1/me/account-deletion`

Angemeldet. `200 { blockers: [{ reason, organizationId | null, organizationName | null, departmentId | null, departmentName | null }] }`

`reason`: `last_owner` | `responsible_person` | `editorial_responsible` | `platform_admin`

## `DELETE /v1/me/account`

Angemeldet, kein Inhalt. Höchstens fünf Versuche je Konto in zehn Minuten.

| Antwort | Bedeutung |
|---|---|
| `204` | Konto gelöscht, alle Sitzungen beendet |
| `409 account_deletion_blocked` | dazu `blockers` wie oben |
| `429 rate_limited` | später erneut |
| `502 account_deletion_incomplete` | Daten entfernt, Zugang noch nicht; Aufruf wiederholen |

Das Konto kommt immer aus dem Token, nie aus der Anfrage.

## `GET /v1/app-version`

Öffentlich. `200 { minimumVersion: "1.0.0" }`. Die App vergleicht beim Start. Schlägt der Aufruf fehl, startet sie normal.

## `GET /v1/channels/connect/:platform/start`

Neu: `client=app` (optional). Ohne Angabe wie bisher. Der Rückruf führt dann bei Erfolg und Fehler auf `/zurueck-zur-app`, im Fehlerfall mit `oauthError`.

## `GET /v1/oauth-pending?organizationId=…`

Angemeldet, `social_account.manage` im Geltungsbereich der Verbindung. Liefert die neueste offene, nicht abgelaufene Verbindung, die **die eigene Person** gestartet hat, oder `{ pending: null }`.

## CORS

Zusätzlich zu `WEB_BASE_URL`: `tauri://localhost` (Linux, macOS, iOS) und `http://tauri.localhost` (Windows, Android). Keine Platzhalter.
