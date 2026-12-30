# Data Model

## Mitgliedschaften (`organization_`, `department_`, `team_memberships`)

| Spalte | Typ | Regel |
|---|---|---|
| `role` | vorhanden | die Vorlage |
| `expires_at` | vorhanden | gilt auch für Anpassungen |
| `added_permissions` | `text[] not null default '{}'` | nur bekannte Rechte, nie `billing.manage` |
| `removed_permissions` | `text[] not null default '{}'` | nur bekannte Rechte; leer bei `organization_owner` |

`member.invite` und `member.remove` stehen in jeder Spalte nur gemeinsam. Ein Recht steht nie in beiden Spalten.

**Wirksam** je Zeile: `(role_permissions(role) ∪ added) − removed`. Je Person und Bereich: Vereinigung über alle gültigen Zeilen, einschließlich der höheren Stufen.

Die Spalten sind für `authenticated` nicht direkt schreibbar: Das Einfügerecht wird tabellenweit entzogen und nur für die bisherigen Spalten neu vergeben. Geschrieben wird nur über `set_membership_permissions`.

## Einladungen

`invitations.added_permissions text[] not null default '{}'`. Die Migration setzt bei offenen Einladungen mit Rolle `team_manager` das Admin-Paar; `accept_invitation` übernimmt die Spalte. Neue Einladungen lassen sie leer.

## Übernahme

Bestehende Mannschaftsmitgliedschaften mit `team_manager` bekommen `added_permissions = {member.invite, member.remove}`.

## Neues Recht

`player.invite`, Rahmenrecht (`core`), in `team_manager`, `department_admin`, `organization_admin`, `organization_owner`.

## Vorlagen

Die heutigen Rollen; `team_manager` ohne `member.invite` und `member.remove`. Anzeigenamen wie „Trainer“ kommen mit der Oberfläche (Paket 2).

## Audit

Aktion `membership.permissions_changed` mit Mitgliedschaft, betroffener Person, Bereich, Zusätzen und Abzügen vorher und nachher.

## Trainer ohne Mitgliederverwaltung

Mit `player.invite` funktionieren die bisherigen Wege zu Spieler-Einladungen weiter: `create_invitation`, `resend_invitation`, `email_has_membership` und die Einladungsrichtlinien; in der API Kader, Personenseite und Einladungsliste. `connect_person_account` verbindet für sie nur Konten mit Spieler-Mitgliedschaft in der eigenen Mannschaft.
