# Vertragsänderungen

## Person

`DirectoryPerson`: `departmentId`, `teamId` entfallen; neu `assignments: { id, departmentId, teamId | null }[]` (nur sichtbare). `hasOtherAssignments: boolean` steht am `PersonRecord`, denn nur die Personenseite braucht es.
`PeopleList`-Eintrag: statt `departmentId`, `teamId` `groups: { departmentId, teamId | null }[]` (nur sichtbare).

## Endpunkte

| Endpunkt | Änderung | Recht |
|---|---|---|
| `POST /v1/organizations/:id/directory-people` | Eingabe wie bisher (`departmentId`, `teamId` = erste Zuordnung), neu `allowDuplicate`; `409 person_exists` | `directory.read` auf der Zielgruppe |
| `PATCH /v1/directory-people/:id` | ohne `departmentId`, `teamId`; `409 import_identity_required` | `directory.read` in irgendeiner Zuordnung |
| `POST /v1/directory-people/:id/assignments` | neu: `{ departmentId, teamId | null }`; `201`, `409 assignment_exists` | Person sehen **und** `directory.read` auf der Zielgruppe |
| `DELETE /v1/directory-people/:id/assignments/:assignmentId` | neu; Kadereintrag wird inaktiv; `204` | `directory.read` auf der Gruppe dieser Zuordnung |
| `GET /v1/organizations/:id/directory-people?departmentId&teamId` | filtert über Zuordnungen | wie bisher |
| `GET /v1/playerboard/teams/:teamId/players` | für Trainer zusätzlich `unavailable`: `left`, `not_in_team` oder `null` | wie bisher |
| `POST /v1/playerboard/players` | nur noch `{ teamId, directoryPersonId, jerseyNumber?, position? }`; `409 person_not_in_team`, `409 person_left` (ausgetreten) | `training.manage` |
| `PATCH /v1/playerboard/players/:id` | nur `jerseyNumber`, `position`, `active`; erneutes Aktivieren: `409 person_not_in_team`, `409 person_left` | `training.manage` |
| `POST /v1/playerboard/players/:id/invite` | ohne `email`; `409 person_left` | wie bisher |

Alle Eingaben als Zod-Schemas in `packages/contracts`, strikt. Audit: `directory_person.assigned`, `directory_person.unassigned` (Metadaten nur IDs).
