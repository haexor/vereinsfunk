# Research: Personen nur an einer Stelle

## Ausgangslage

`directory_people` hat genau eine `department_id` und eine `team_id` (Migration 2026080703). Daran hängen die RLS-Policy `directory_people_select`, mehrere Datenbankfunktionen (Einladen, Konto verbinden, Personenprofil, Einwilligungsnachweise, PlayerBoard-Kader), die Personenliste, Einwilligungen und der Abgleich. PlayerBoard legt Personen über `playerboard_create_player` selbst an.

## R1: Datenmodell

**Decision**: Neue Tabelle `directory_person_assignments`; die Spalten `department_id` und `team_id` an der Person entfallen.

**Rationale**: Eine einzige Quelle für "wohin gehört die Person". Mit dem Entfernen der Spalten schlägt jede vergessene Stelle laut fehl, statt still nur eine Zuordnung zu sehen (FR-005).

**Alternatives considered**: Spalten als "Hauptgruppe" behalten und weitere in einer Tabelle führen: zwei Quellen, jede vergessene Stelle wäre ein stiller Fehler. Zuordnungen als Array an der Person: keine Fremdschlüssel gegen Vereinsgrenzen (.spaex/constitution.md).

## R2: Ein Prüfpunkt für Rechte

**Decision**: `authz.has_person_permission(person_id, permission)` (Vereinsrecht oder Recht in irgendeiner Zuordnung) und `authz.person_in_team(person_id, team_id)`. Alle Policies und Funktionen nutzen diese beiden; in der API eine Entsprechung `requirePermissionInAnyScope`.

**Rationale**: Die Regel steht heute fünfmal ausgeschrieben im SQL. Einmal formuliert, ist sie einmal zu testen.

## R3: Abgleich mit Datenquellen

**Decision**: Jede Zuordnung merkt sich optional ihre Quelle (`source_id`). Nennt ein Abgleich eine andere Mannschaft, ersetzt er nur die Zuordnung derselben Quelle; von Hand gesetzte bleiben.

**Rationale**: Heute folgt eine Person beim Jahrgangswechsel der Quelle. Rein additiv stünde ein Kind nach jedem Wechsel zusätzlich in der alten Mannschaft, und dessen alter Trainer behielte Zugriff.

**Alternatives considered**: Rein additiv (aus genanntem Grund verworfen).

## R4: Umstellung der Bestandsdaten

**Decision**: Eine Zuordnung aus den heutigen Spalten (mit `source_id` der Person) plus eine je Mannschaft, in deren PlayerBoard-Kader die Person steht (nur aktive Einträge, ohne Quelle).

**Folge**: Trainer und Abteilungsleitung einer Kadermannschaft sehen die Person danach auch im Verzeichnis (mit Geburtsjahr, E-Mail und, mit dem Recht dazu, Einwilligungen). Sie sahen sie bisher im Kader; FR-004 erlaubt das. Inaktive Einträge zählen nicht: Wer die Mannschaft verlassen hat, bleibt für ihren Trainer verborgen.

## R5: Einwilligungen bei mehreren Abteilungen

**Decision**: `consent.manage` in jeder zugeordneten Abteilung darf die Einwilligungen der Person sehen und verwalten. Bei der Vorbelegung der Gültigkeit zählt die kürzeste Frist der zugeordneten Abteilungen. Die Abteilungsbindung einer Einwilligung (`departmentIds`) bleibt unverändert.

**Rationale**: FR-004; die kürzeste Frist ist die vorsichtige Wahl.

## R6: Mannschaft oder Abteilung gelöscht

**Decision**: Beim Löschen einer Mannschaft bleibt die Zuordnung zur Abteilung (ohne Doppel). Beim Löschen einer Abteilung verschwinden ihre Zuordnungen. Personen bleiben immer.

**Rationale**: Entspricht dem heutigen Verhalten (`on delete set null`); die Abteilungsleitung verliert die Person nicht.

## R7: Doppelte Personen

**Decision**: `POST .../directory-people` antwortet `409 person_exists`, wenn im Verein schon jemand mit gleichem Vor- und Nachnamen und Geburtsjahr steht; mit `allowDuplicate: true` wird trotzdem angelegt. Ohne Geburtsjahr keine Prüfung. Die Antwort enthält keine weiteren Angaben.

**Folge**: Wer anlegen darf, kann so erfahren, dass es eine Person mit diesem Namen und Jahrgang im Verein gibt. Die Spezifikation will diesen Hinweis.

## R8: Personendaten in PlayerBoard

**Decision**: Kader ändert nur Rückennummer, Position, aktiv. Die Einladung aus dem Kader nimmt keine Adresse mehr an, sondern verweist zur Person, wenn keine eingetragen ist. Der Schutz `import_identity_required` (Umbenennen einer importierten Person ohne externe ID) zieht auf `PATCH /v1/directory-people/:id` um.

**Folge**: Wem per Rechteanpassung `directory.read` fehlt, der kann trotz `training.manage` keine Namen mehr ändern.
