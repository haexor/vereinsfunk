# Implementation Plan: Rechte je Person und Admin-Rollen

**Branch**: `008-module-permissions` | **Date**: 2026-12-30 | **Spec**: [spec.md](spec.md)

## Summary

Die heutigen Mitgliedschaften werden zu Zuteilungen: Die Rolle ist die Vorlage, zwei neue Spalten halten Zusätze und Abzüge. Die drei SQL-Funktionen `authz.has_*_permission` und die TypeScript-Funktion `hasPermission` rechnen damit. „Admin“ ist das Rechtepaar `member.invite` + `member.remove`. Die Vorlage `team_manager` verliert das Admin-Paar; bestehende Trainer und offene Trainer-Einladungen bekommen es als Zusatz. Kein neues Schema für Personen oder Bereiche.

## Technical Context

- **Sprache**: TypeScript (strict), SQL (Postgres/Supabase)
- **Abhängigkeiten**: Fastify, Zod, supabase-js; keine neuen
- **Speicher**: bestehende Tabellen `organization_`, `department_`, `team_memberships`
- **Tests**: Vitest, pgTAP (`supabase/tests`)
- **Projektart**: Monorepo mit `apps/api`, `apps/web`, `apps/worker`, `packages/*`
- **Randbedingung**: Ohne Zusätze und Abzüge verhält sich alles wie heute.
- **Umfang**: eine Migration, ein Endpunkt, keine Oberfläche

## Constitution Check

Geprüft gegen `.spaex/constitution.md` (`.specify/memory/constitution.md` ist eine unausgefüllte Vorlage).

| Regel | Ergebnis |
|---|---|
| Arbeit im Worktree, PR nach `main`, Rebase-Merge | erfüllt |
| Vorhandenes erweitern statt parallel bauen (graphify/Reuse) | erfüllt, siehe Reuse |
| Tests mit Verhaltensänderung, RLS positiv und negativ | in quickstart und Tasks |
| Keine Secrets, keine lokalen Pfade, keine Agenten-Verweise | erfüllt |
| Kein Raten bei Sicherheit: Regel nur an einer Stelle | SQL: `authz.role_permissions`; TS: `rolePermissions`; Gleichheit per Test |

Keine Verletzungen. Vor der Umsetzung entsteht `docs/adr/ADR-015-permission-adjustments.md`.

## Reuse

**Unverändert genutzt**

- `authz.role_permissions(role)`: Rechte je Vorlage (`supabase/migrations`, zuletzt neu definiert mit Matchspace)
- `public.set_membership_expiry` und `prevent_last_owner_removal`: Befristung und Inhaberschutz
- Modulrahmen: `authz.module_enabled`, `findDisabledModule` (`apps/api/src/auth.ts`)
- Audit-Weg der Mitgliederrouten (`apps/api/src/routes/members.ts`)
- Einladungen (`apps/api/src/routes/invitations.ts`, Tabelle `invitations`): eine angenommene Einladung erzeugt eine Zuteilung ohne Anpassungen
- `permissionModule` (`packages/authorization/src/index.ts`)

**Erweitert**

| Artefakt | Bekommt | Betroffene Aufrufer |
|---|---|---|
| `authz.has_organization_permission`, `has_department_permission`, `has_team_permission` | rechnen mit `authz.role_permissions` plus Zusätze minus Abzüge | keine Signaturänderung; alle RLS-Regeln profitieren |
| `authz.can_assign_role` | Teilmengenregel statt Rang | `change_membership_role`, Einfügeregeln, Einladungsfunktionen, Mitglieder- und Einladungsrouten |
| `authz.can_remove_role` | **neue Signatur:** bekommt Zusätze und Abzüge der betroffenen Zuteilung | die drei Löschregeln, `change_membership_role`, `set_membership_expiry`, `members.ts`, `scopeAuthorization.ts` |
| Einfügerecht auf den drei Mitgliedschaftstabellen | nur noch auf die bisherigen Spalten | direkte Einfügungen der API mit Nutzerrechten |
| `invitations` und `public.accept_invitation` | Spalte `added_permissions`, nur für den Bestand befüllt | Annahme von Einladungen |
| `hasPermission`, `canAssignRole`, `canRemoveRole` | nehmen `Grant` (Rolle oder Rolle mit Anpassungen) | `rolesForScope`, `scopeAuthorization`, `personAccess`, `groupRights`, `agentProposalAuthorization` |
| `rolePermissions` / `authz.role_permissions` | neues Recht `player.invite` | Einladungsroute |
| `authz.membership_scopes()` und sein Zod-Vertrag | liefert angepasste Zuteilungen als Objekt | `useSession`, `useCan`, `useScope`, Modulregister |
| `authz.resolve_review_route`, `membersWithApprovePermission` | Prüferkreis nach wirksamem `post.approve` | Freigaberouten |
| `change_membership_role` | behält Zusätze und Abzüge nicht: neue Vorlage, neuer Stand | Mitgliederroute |

**Neu**

| Was | Warum nichts Vorhandenes reicht | Datei |
|---|---|---|
| `authz.membership_permissions(role, added, removed)` | eine Stelle für die Rechnung, von allen drei `has_*` genutzt | neue Migration |
| `public.set_membership_permissions(...)` | ändert nur Anpassungen; `change_membership_role` ersetzt die Zeile | neue Migration |
| `PATCH /v1/memberships/:scope/:id/permissions` | es gibt keinen Weg, einzelne Rechte zu setzen | `apps/api/src/routes/members.ts` (heute 326 Zeilen; bei Überschreiten der Projektgrenze eigene Datei `memberPermissions.ts`) |

## UI Building Blocks

design: this feature has no user-facing UI, nothing to check.

## Project Structure

```text
specs/008-module-permissions/   spec, plan, research, data-model, contracts, quickstart
supabase/migrations/            eine neue Migration
supabase/tests/                 module_permissions.test.sql
packages/authorization/         Grant, hasPermission, canAssign/Remove
packages/contracts/             memberships.ts
apps/api/src/                   auth.ts, routes/members.ts, routes/invitations.ts, services/*
docs/adr/                       ADR-015
```

## Complexity Tracking

Keine Abweichungen.
