# Data Model

Alle Tabellen tragen `organization_id`; Fremdschlüssel sind zusammengesetzt. RLS an, keine Rechte für `authenticated`.

## player_cards

| Feld | Regel |
|---|---|
| `id`, `organization_id`, `department_id`, `team_id`, `directory_person_id` | Mannschaft und Person desselben Vereins; Kaskade beim Löschen |
| `card_type` | `player`, `new_signing`, `man_of_match`, `top_scorer`, `jubilee`, `season_end`, `coach`, `staff` |
| `draft` | `jsonb`, Form `CardContent` |
| `draft_revision` | `integer`, erhöht sich bei jedem Speichern |
| `updated_by`, `updated_at`, `created_at` | |

Eine Person hat in einer Mannschaft beliebig viele Karten, auch mehrere desselben Typs. Index: (`team_id`, `directory_person_id`).

## player_card_versions

`id`, `organization_id`, `card_id` (Kaskade), `number`, `content` (`jsonb`), `created_by`, `created_at`. Eindeutig (`card_id`, `number`). Ein Trigger lehnt jedes Update ab; Löschen ist erlaubt.

## card_photos

`id`, `organization_id`, `directory_person_id` (Kaskade), `original_path`, `cutout_path` (optional), `width`, `height`, `size_bytes` (beide Dateien zusammen), `created_by`, `created_at`. Höchstens fünf je Person. Die Größe zählt zum Speicher des Vereins, nicht zu einer Abteilung oder Mannschaft; `add_card_photo()` prüft die Grenze beim Eintragen.

## card_frames

`id`, `organization_id`, `name` (1–60), `storage_path`, `font_color` (`#rrggbb`), `rights_confirmed_by`, `rights_confirmed_at`, `retired_at`. Entfernen setzt `retired_at`; die Datei bleibt, solange eine Version sie verwendet.

## CardContent (Zod, `packages/contracts/src/cards.ts`)

| Feld | Regel |
|---|---|
| `name` | 1–40 Zeichen |
| `position` | Kürzel aus fester Liste; fehlt bei `coach`, `staff` |
| `attributes` | sechs Ganzzahlen 1–99; fehlt bei `coach`, `staff` |
| `rating` | `{ value: 1–99, manual: boolean }`; fehlt bei `coach`, `staff` |
| `occasionLine` | höchstens 40 Zeichen, nur bei Anlasstypen |
| `roleTitle`, `since` | nur bei `coach`, `staff`; `since` ist eine Jahreszahl |
| `photo` | `{ photoId, useCutout, x, y, scale }` oder `null` |
| `frameId` | eigener Rahmen oder `null` für das mitgelieferte Design |

Die Stufe wird nicht gespeichert, sondern aus `rating.value` berechnet: bis 64 Bronze, 65–74 Silber, ab 75 Gold.
Name, Vereinsfarben und Wappen: Der Name steht im Inhalt; Farben und Wappen kommen beim Zeichnen aus der aktuellen Marke.

## Audit

`card.version_saved`, `card.version_deleted`, `card.imported`, `card_photo.uploaded`, `card_frame.created`, `card_frame.retired`.
