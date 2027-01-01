# Data Model: Vereinsfunk als installierbare App

## Datenbank

### `profiles` (erweitert)

| Feld | Regel |
|---|---|
| `deleted_at timestamptz null` | gesetzt durch `delete_account`, nie zurückgesetzt |
| `display_name` | nach dem Löschen „Gelöschtes Konto“ |
| `avatar_path` | nach dem Löschen `null` |

`profiles_update_self` verlangt zusätzlich `deleted_at is null`.

### `deleted_minor_accounts`

`organization_id`, `profile_id` (zusammen Schlüssel). Hält je Verein fest, dass eine Person beim Löschen minderjährig war. Offene Beiträge brauchen dann weiter die Freigabe durch Erwachsene (`is_profile_minor`). Nur `service_role`.

### `oauth_states` (erweitert)

`started_in_app boolean not null default false`

### `oauth_pending_connections` (erweitert)

`return_code text null`, genau sechs Ziffern. Nur gesetzt, wenn die App die Verbindung gestartet hat. Nur `service_role`.

### `public.account_deletion_blockers(target uuid) returns jsonb`

Nur `service_role`. Liste aus `{ reason, organizationId, organizationName, departmentId, departmentName }` (Abteilung nur bei einem Kanal, der ihr gehört):

| `reason` | Wann | Nächster Schritt |
|---|---|---|
| `last_owner` | einzige unbefristete Inhaberschaft eines Vereins | Der Betreiber trägt eine andere Person ein; in der App lässt sich die Inhaberschaft nicht übergeben |
| `responsible_person` | in `organization_profiles.responsible_person_profile_id` | andere Person eintragen |
| `editorial_responsible` | in einem nicht archivierten Kanal für Inhalte verantwortlich | andere Person eintragen |
| `platform_admin` | Zeile in `platform_admins` (ohne Verein) | Betreiberrolle abgeben |

### `public.delete_account(target uuid, correlation uuid) returns void`

Nur `service_role`, eine Transaktion, wiederholbar:

1. Profil sperren; ist `deleted_at` gesetzt, ohne Wirkung enden.
2. Hindernisse prüfen; gibt es welche, Fehler `account_deletion_blocked`.
3. Je betroffenem Verein ein `audit_events`-Eintrag `account.deleted`: `entity_id` ist die Kontokennung, `metadata` leer.
4. Mitgliedschaften aller drei Ebenen löschen (Rechteanpassungen folgen), dazu persönliche Prüfer- und Vertrauenseinträge, Entwürfe der Textwerkstatt, Vorschläge ohne Beitrag und Gespräche mit dem Assistenten. Zuständigkeiten für Kanäle leeren.
5. `directory_people.profile_id` leeren. Die Personen bleiben.
6. Namen und Bild ersetzen, `deleted_at` setzen.

### Trigger `reject_deleted_account`

Vor Einfügen und Ändern in den drei Mitgliedschaftstabellen und `platform_admins` und vor dem Setzen von `directory_people.profile_id` und der verantwortlichen Personen in Impressum und Kanälen: Fehler, wenn das Profil `deleted_at` trägt.

## Zustände der Löschung

`aktiv` → `Daten entfernt` (`deleted_at` gesetzt) → `Zugang entfernt` (GoTrue). Scheitert der letzte Schritt, antwortet die API mit 502. Die Person ist noch angemeldet, und ein neuer Versuch holt nur ihn nach. Bleibt er aus, erledigt das der Worker alle fünf Minuten (`finish-account-deletions`).

## Auf dem Gerät (App)

Schlüsselspeicher: Dienst `de.playerboard.vereinsfunk`, Eintrag `refresh-token`.

`device.db` (SQLite, unverschlüsselt), Schemastand in `PRAGMA user_version`, Migrationen nur vorwärts:

| Tabelle | Felder | Inhalt |
|---|---|---|
| `device_values` | `key text primary key`, `value text not null` | `vf-scope-cookie`, `vf-brand`, Logo-Pfad, Entwürfe, Ansichtseinstellungen; **nie** Token |

Paket 3 ergänzt die Tabellen für Trainings, Paket 4 die Warteschlange für Änderungen.

Abmelden und Kontolöschung leeren alle Tabellen (mit `secure_delete`), das Token und den Zwischenspeicher der Logos. Beim Lesen prüft Zod jeden Wert. Ungültiges gilt als nicht vorhanden.
