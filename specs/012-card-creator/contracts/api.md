# API

Alle Routen verlangen Anmeldung und das aktive Modul. Ohne `card.view` auf der Mannschaft: `404 not_found`. Mit `card.view`, aber ohne `card.manage` bei Verwaltungsaktionen: `403`.

| Route | Recht | Zweck |
|---|---|---|
| `GET /v1/teams/:teamId/cards` | view | Mit `manage`: alle Personen der Mannschaft mit ihren Karten. Sonst: je Person, die der Mannschaft zugeordnet und nicht ausgetreten ist, die neueste Version jedes Typs |
| `PUT /v1/teams/:teamId/cards/:personId/:type` | manage | Entwurf anlegen oder speichern; Body `{ content, expectedRevision, source? }`; `409 draft_conflict`, `409 person_not_in_team`, `409 person_left` |
| `GET /v1/cards/:cardId` | view | Karte; Entwurf und ältere Versionen nur mit manage |
| `POST /v1/cards/:cardId/versions` | manage | Entwurf als Version speichern |
| `DELETE /v1/card-versions/:versionId` | manage | Version löschen |
| `POST /v1/teams/:teamId/card-photos/:personId` | manage | Multipart `original`, optional `cutout`; `409 consent_missing` |
| `GET /v1/organizations/:id/card-frames` | view auf einer Mannschaft | verfügbare Rahmen |
| `POST /v1/organizations/:id/card-frames` | manage auf Vereinsebene | Multipart Bild, `name`, `fontColor`, `rightsConfirmed=true`; `422 invalid_frame` |
| `DELETE /v1/card-frames/:id` | manage auf Vereinsebene | außer Gebrauch nehmen |

Antworten enthalten für Fotos und Rahmen signierte URLs mit zehn Minuten Gültigkeit. Fehlt die Einwilligung, ist `photoUrl` `null` und `photoBlocked` `true`.

Rahmenbilder: PNG oder WebP, Seitenverhältnis 5:7 (±1 %), mindestens 1000 × 1400, höchstens 5 MiB.
