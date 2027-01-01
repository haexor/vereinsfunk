# API

Alle Routen verlangen Anmeldung und das aktive Modul. Ohne `card.view` auf der Mannschaft: `404 not_found`. Mit `card.view`, aber ohne `card.manage` bei Verwaltungsaktionen: `403`.

| Route | Recht | Zweck |
|---|---|---|
| `GET /v1/teams/:teamId/cards` | view | Personen der Mannschaft, die nicht ausgetreten sind, mit der Zahl ihrer Karten. Ohne `manage` nur Personen mit gespeicherten Karten, gezählt werden nur diese |
| `GET /v1/teams/:teamId/cards/:personId` | view | Sammlung einer Person: Karten, jüngste zuerst, je mit der neuesten Version; mit `manage` auch Entwürfe und Fotos |
| `PUT /v1/teams/:teamId/cards/:personId/:cardId` | manage | Entwurf anlegen oder speichern; die Kennung einer neuen Karte wählt der Client; Body `{ type, content, expectedRevision, source? }`; `409 draft_conflict`, `409 person_not_in_team`, `409 person_left`, `422 photo_not_found`, `422 frame_not_found` |
| `GET /v1/cards/:cardId` | view | Karte mit allen Versionen; Entwurf nur mit manage |
| `DELETE /v1/cards/:cardId` | manage | Karte samt Versionen löschen |
| `POST /v1/cards/:cardId/versions` | manage | Entwurf als Version speichern; Body `{ expectedRevision }`, damit niemand einen ungesehenen Stand speichert; `409 draft_conflict` |
| `DELETE /v1/card-versions/:versionId` | manage | Version löschen |
| `POST /v1/teams/:teamId/card-photos/:personId` | manage | Multipart `original`, optional `cutout` in gleicher Größe; `409 consent_missing`, `409 photo_limit_reached`, `409 storage_limit_reached`, `422 invalid_photo` |
| `GET /v1/organizations/:id/card-frames` | view auf einer Mannschaft | verfügbare Rahmen |
| `POST /v1/organizations/:id/card-frames` | manage auf Vereinsebene | Multipart Bild, `name`, `fontColor`, `rightsConfirmed=true`; `422 invalid_frame` |
| `DELETE /v1/card-frames/:id` | manage auf Vereinsebene | außer Gebrauch nehmen |

Antworten enthalten für Fotos und Rahmen signierte URLs mit zehn Minuten Gültigkeit. Fehlt die Einwilligung, ist `photoUrl` `null`. `photoBlocked` ist dann `true`, aber nur mit `card.manage`. Ohne `card.manage` fehlt auch der Verweis `content.photo`: Spieler erfahren nicht, wem eine Einwilligung fehlt.

Kommt dieselbe Speicherung eines Entwurfs noch einmal an (gleiche Karte, gleicher Inhalt, die Revision ist genau um eins weiter), antwortet die API mit dem gespeicherten Stand statt mit `draft_conflict`. So kostet eine verlorene Antwort nichts.

Wird eine Einwilligung widerrufen oder durch eine neue ersetzt, die keine Fotos mehr erlaubt, löscht die API die Kartenfotos. Beginnt eine Einwilligung für Fotos erst später, bleiben sie gespeichert, aber ausgeblendet. Abgelaufene Einwilligungen und Austritte räumt der Worker nachts auf. Die Auskunft über eine Person (`GET /v1/data-subjects/:personId/export`) enthält `cards` mit Entwurf und Versionen und `cardPhotos` mit den Angaben zu den Fotos.

Je Person bleiben höchstens fünf Fotos. Ein weiteres ersetzt das älteste, das weder ein Entwurf noch eine Version verwendet; sind alle in Gebrauch, kommt `photo_limit_reached`.

Rahmenbilder: PNG oder WebP, Seitenverhältnis 5:7 (±1 %), mindestens 1000 × 1400, höchstens 5 MiB.
