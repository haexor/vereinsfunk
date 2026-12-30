# Data Model

## directory_person_assignments (neu)

| Feld | Typ | Regel |
|---|---|---|
| id | uuid | PK |
| organization_id | uuid | not null |
| person_id | uuid | not null; FK `(organization_id, person_id)` auf `directory_people`, `on delete cascade` |
| department_id | uuid | not null; FK `(organization_id, department_id)` auf `departments`, `on delete cascade` |
| team_id | uuid | null; FK `(organization_id, department_id, team_id)` auf `teams` |
| source_id | uuid | null = von Hand; FK auf `integration_sources`, `on delete set null (source_id)` |
| created_at | timestamptz | not null, default now() |

- `unique nulls not distinct (person_id, department_id, team_id)`
- Indizes: `(organization_id, department_id, team_id)`, `(person_id)`
- Trigger vor dem Löschen einer Mannschaft: Zuordnung auf die Abteilung zurückführen oder, wenn die schon besteht, löschen.
- RLS an und erzwungen. `select` für `authenticated` mit `directory.read` auf Verein, Abteilung oder Mannschaft **dieser Zeile**; Schreiben nur über die Service Role.

## directory_people

`department_id`, `team_id` und `directory_people_scope_idx` entfallen.

## Funktionen

- `authz.has_person_permission(target_person_id uuid, permission text) returns boolean` (security definer)
- `authz.person_in_team(target_person_id uuid, target_team_id uuid) returns boolean` (security definer)

Umzustellen (jeweils die letzte Fassung, per `pg_get_functiondef` geprüft): Policy `directory_people_select`, Policy `playerboard_players_insert`, `create_invitation`, `connect_person_account`, `person_profile`, `authz.can_read_consent_evidence_object`, `playerboard_create_player` (bis Lieferung 2, dann entfernt) sowie jede weitere Funktion, die der Wächtertest findet.

## Zustände

- Person ohne Zuordnung: nur mit Vereinsrecht sichtbar.
- Status `left`: Zuordnungen bleiben; keine neue Kaderaufnahme.
- Zuordnung entfernt, Kadereintrag vorhanden: Eintrag wird `active = false`, Punkte bleiben.
