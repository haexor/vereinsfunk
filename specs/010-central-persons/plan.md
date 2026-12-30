# Implementation Plan: Personen nur an einer Stelle

**Branch**: `010-central-persons` | **Date**: 2026-12-31 | **Spec**: [spec.md](spec.md)

## Summary

Personen entstehen nur unter "Mitglieder" und durch den Abgleich. Eine Person kann mehreren Mannschaften zugeordnet sein (neue Tabelle statt zweier Spalten). PlayerBoard wählt nur noch aus. Entscheidungen: [research.md](research.md).

## Technical Context

TypeScript strict, Fastify, Nuxt, Supabase (Postgres, RLS), Zod, vitest, pgTAP. Keine neuen Abhängigkeiten. Die Personenliste lädt Zuordnungen in einer Abfrage mit (`fetchAllRows`), keine Abfrage je Person.

## Constitution Check

| Regel | Stand |
|---|---|
| `organization_id`, zusammengesetzte Fremdschlüssel, RLS mit positiven und negativen Tests | erfüllt (data-model.md) |
| Service Role nur in API und Workern | erfüllt |
| Audit externer und sensibler Aktionen | Zuordnen und Entfernen werden auditiert |
| Zod an Systemgrenzen, Dateien ≤ 500 Zeilen, Tests in eigenen Dateien | erfüllt |
| Migration und Wiederherstellung | nur vorwärts; Rückweg ist die Sicherung vor dem Ausrollen, weil mehrere Zuordnungen nicht in zwei Spalten passen |

Nach dem Entwurf erneut geprüft: keine Abweichung.

## Lieferung

1. **Zuordnungen** (eigener PR): Migration mit Datenübernahme, Rechtefunktionen, API, Abgleich, Einwilligung, "Mitglieder" und Personenseite, Doppelhinweis. PlayerBoard funktioniert unverändert weiter.
2. **PlayerBoard wählt nur aus** (eigener PR): Anlegen und Personendaten aus Kader und API entfernen, `playerboard_create_player` löschen, Rückweg zu "Person hinzufügen".

Vor jedem PR: Review mit `/code-review`. Danach wird specs/009 (Card Creator) auf `directory_person_assignments` angepasst.

## Project Structure

```text
supabase/migrations/<neu>_person_assignments.sql
supabase/tests/person_assignments.test.sql
packages/contracts/src/{integrations,people,playerboard}.ts
apps/api/src/routes/personAssignments.ts
apps/api/src/services/personGroups.ts          # Zuordnungen laden und abbilden
apps/api/src/{auth.ts, routes/{directory,consent,consentRequests,dataSubjects}.ts}
apps/api/src/services/{peopleList,personAccess,personRecord,sharedAccount,consent}.ts, services/sync/people.ts
apps/api/src/routes/playerboard/players.ts
apps/web/app/components/PersonGroupsCard.vue
apps/web/app/pages/{mitglieder,playerboard}/…
```

## Reuse

**Reused as it is**

- `authz.has_department_permission`, `authz.has_team_permission` (supabase/migrations/2026123002_permission_adjustments.sql:100)
- `resolveDirectoryScope`, `toPermissionScope` (apps/api/src/services/scopeAuthorization.ts:56, :33)
- `fetchAllRows`, `fetchAllRowsForIds` (apps/api/src/supabase.ts:7, :24)
- `createAuditRecorder` (apps/api/src/routes/shared.ts:71)
- `groupsForNewPerson` (apps/web/app/utils/peopleList.ts:45), `useCan` (apps/web/app/composables/useCan.ts:12), `useLatestRequest` (apps/web/app/composables/useLatestRequest.ts:13), `confirmWithReason`/`confirmAction` (apps/web/app/utils/confirmAction.ts:41)
- Abgleichplanung `planSync`, `createPeopleMatchStrategy` (apps/api/src/services/sync/people.ts)

**Extended**

- `rolesOfLinkedPerson` (apps/api/src/services/sharedAccount.ts): mehrere Gruppen je Person; Aufrufer peopleList.ts und personAccess.ts.
- `loadClubPeople`/`shownIn` (apps/api/src/services/peopleList.ts): Gruppen aus Zuordnungen; Aufrufer `loadPeopleList`, `loadGroupSizes`.
- `departmentOfDirectoryPerson`, `resolveConsentValidityMonths` (apps/api/src/services/consent.ts:225): mehrere Abteilungen; Aufrufer consent.ts, consentRequests.ts, consentPublic.ts.
- Abgleich (services/sync/people.ts): schreibt Zuordnungen mit Quelle.
- `PATCH /v1/directory-people/:id` (routes/directory.ts): übernimmt `import_identity_required` aus routes/playerboard/players.ts.

**New**

- Tabelle `directory_person_assignments`. Verworfen: Spalten an `directory_people`, `team_memberships` (Aufgaben von Konten, nicht Personen), `playerboard_players` (Kader eines Moduls).
- `authz.has_person_permission`, `authz.person_in_team`. Verworfen: die ausgeschriebene Regel in `directory_people_select`, die an fünf Stellen kopiert ist und jetzt ersetzt wird.
- `requirePermissionInAnyScope` (apps/api/src/auth.ts). Verworfen: `requirePermission` (auth.ts:247, ein Geltungsbereich), `requirePermissionAnyOf` (auth.ts:283, mehrere Rechte, ein Bereich).
- `routes/personAssignments.ts`, `services/personGroups.ts`. Verworfen: Erweiterung von routes/directory.ts (Dateigröße).

## UI Building Blocks

**Reused**: `PageHeader`, `EmptyState`, `ListRow`, `ListFilterBar`, `Select*`, `SearchableSelect`, `ConfirmDialog` (über `confirmAction()`), `ModuleTeamChoice`, `.card`, `ShadcnButton`, `UiInput`.

**Extended**

- `PersonDetailsCard`: "Gehört zu" entfällt aus dem Formular.
- Seite `mitglieder/neu`: Vorauswahl der Mannschaft aus der Adresse, Rückweg nur über den festen Wert `von=kader` (keine freie Zieladresse), Doppelhinweis mit "Trotzdem anlegen".
- Seite `playerboard/kader`: nur Auswahl aus Personen der Mannschaft (mehrere auf einmal), ohne Personenfelder.

**New**

- `PersonGroupsCard`: Zuordnungen einer Person mit "Hinzufügen" und "Entfernen" (Bestätigung nennt die Folge für den Kader); Zeile "Außerdem in weiteren Gruppen", ohne sie zu nennen. Bekommt eine Zeile in DESIGN.md.

## Risiken

- **Vergessene Stelle mit alter Spalte**: SQL-Funktionen als Text fallen erst beim Aufruf auf. Wächtertest in pgTAP sucht in `pg_proc` nach `directory_people` zusammen mit `.team_id`/`.department_id` der Person; dazu `supabase db lint`.
- **Zu viel Sichtbarkeit**: negative Isolationstests je Rolle (Trainer, Abteilungsleitung, anderer Verein) für Liste, Einzelabruf, Einwilligung, Profil.
- **Datenübernahme**: Migrationstest mit Bestand (Kader in zweiter Mannschaft, Person ohne Gruppe, nur Abteilung, Quelle).
