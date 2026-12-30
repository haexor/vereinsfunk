# Implementation Plan: Oberfläche „Rechte vergeben“

**Branch**: `009-permissions-ui` | **Date**: 2026-12-31 | **Spec**: [spec.md](spec.md)

## Summary

Ein Reiter „Rechte“ unter „Mitglieder“ listet die Zuteilungen der oben gewählten Gruppe. Eine Detailseite je Zuteilung zeigt den Admin-Schalter und je Recht einen Schalter. Was schaltbar ist und warum nicht, liefert ein neuer Lese-Endpunkt; gespeichert wird über den vorhandenen `PATCH`. Keine Migration.

## Technical Context

- **Sprache**: TypeScript (strict)
- **Abhängigkeiten**: Nuxt, `@haex-space/ui`, Fastify, Zod; keine neuen
- **Speicher**: unverändert (Paket 1)
- **Tests**: Vitest (Pakete, API, Web)
- **Randbedingung**: 360 px ohne waagerechtes Scrollen, Tastatur, Stand nie nur über Farbe
- **Umfang**: ein Endpunkt, zwei Seiten, eine Komponente

## Constitution Check

Geprüft gegen `.spaex/constitution.md`.

| Regel | Ergebnis |
|---|---|
| Worktree, PR nach `main`, Rebase-Merge | erfüllt |
| Vorhandenes erweitern statt parallel bauen | siehe Reuse |
| Sicherheit an einer Stelle | Die Oberfläche entscheidet nichts; API und Datenbank prüfen |
| Tests mit Verhaltensänderung | in den Tasks |

Keine Verletzungen. Kein ADR nötig: das Modell steht in ADR-015.

## Reuse

**Unverändert genutzt**

- `GET /v1/organizations/:id/members` (`apps/api/src/routes/members.ts`): liefert Zuteilungen mit Rolle, `added`, `removed`; die Liste filtert auf die gewählte Gruppe
- `PATCH /v1/memberships/:scope/:membershipId/permissions` und `public.set_membership_permissions`
- `grantedPermissions`, `canRemoveRole`, `permissionModule` (`packages/authorization/src/index.ts`)
- Modulstand: `moduleStatusProvider.modulesForScope` (`apps/api/src/moduleStatus.ts`)
- `useActiveScope`, `useScopedLoad`, `useApiClient`, `confirmAction`, `accessErrorMessage` (`apps/web/app/`)
- `appModuleRegistry` (Modulnamen), `roleLabels`

**Erweitert**

| Artefakt | Bekommt | Betroffene Aufrufer |
|---|---|---|
| `apps/web/app/modules/areas.ts`, `frameworkNavigation.ts` | zweite Seite `/mitglieder/rechte` unter „Mitglieder“ für `member.invite`, Detailroute | Hauptmenü, `PageTabs` |
| `AccessRoleRow.vue` | Hinweise „Admin“ und „angepasst“, Link „Rechte“, Rückfrage beim Vorlagenwechsel mit Abweichungen | Personen- und Kontoseite |
| `roleLabels` | `team_manager` heißt „Trainer“ | alle Anzeigen der Aufgabe, `peopleList.test.ts` |
| `loadMembership` (heute Funktion in `members.ts`) | zieht nach `apps/api/src/services/membership.ts` | Mitgliederrouten |
| `packages/authorization` | `withPermission(grant, permission, on)`: berechnet Zusätze und Abzüge nach einem Schalterdruck | neue Detailseite |

**Neu**

| Was | Warum nichts Vorhandenes reicht | Datei |
|---|---|---|
| `GET /v1/memberships/:scope/:membershipId/permissions` | keine Antwort sagt, welches Recht schaltbar ist und warum nicht | `apps/api/src/routes/memberPermissions.ts` (nimmt den vorhandenen `PATCH` mit; `members.ts` hat 390 Zeilen) |
| `permissionLabels` | es gibt keine deutschen Namen für Rechte | `apps/web/app/composables/permissionLabels.ts` |

## UI Building Blocks

**Unverändert genutzt**: `PageHeader` (mit `PageTabs`, `back-to`), `ListRow`, `EmptyState`, `.card`, `ShadcnSwitch`, `ShadcnButton`, `ConfirmDialog` über `confirmAction()`.

**Erweitert**: `PersonAccessCard` über `AccessRoleRow`: Zustände „Admin“ und „angepasst“, Link „Rechte“.

**Neu**: `PermissionSwitches` (`apps/web/app/components/PermissionSwitches.vue`): Admin-Schalter und Rechte nach Bereich, je ein `ShadcnSwitch` mit einem Satz bei Sperre. `GroupRules` und `GroupModules` sind an ihre Daten gebunden. Zeile für `DESIGN.md`: „Rechte einer Zuteilung; oben der Admin-Schalter, darunter je Recht ein Schalter; Gesperrtes zeigt den Stand als Wort mit Grund; jeder Schalter speichert sofort“.

Rückmeldung nach `DESIGN.md` Abschnitt 6: Erfolg ist der geänderte Schalter, Fehler ein roter Satz mit `role="alert"` an der Karte.

## Project Structure

```text
packages/authorization/src/   withPermission
packages/contracts/src/       memberships.ts (Antwortschema)
apps/api/src/                 routes/memberPermissions.ts, services/membership.ts
apps/web/app/pages/mitglieder/rechte/   index.vue, [id].vue
apps/web/app/components/      PermissionSwitches.vue
DESIGN.md
```

## Complexity Tracking

Keine Abweichungen.
