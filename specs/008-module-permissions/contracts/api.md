# Schnittstellen

## PATCH /v1/memberships/:scope/:membershipId/permissions

`scope` ist `organization`, `department` oder `team`.

Anfrage:

```json
{
  "added": ["training.manage"],
  "removed": [],
  "expected": { "added": [], "removed": [] }
}
```

Antwort `200`: `{ "membershipId": "…", "added": ["training.manage"], "removed": [] }`

| Status | `error` | Wann |
|---|---|---|
| 400 | `invalid_request` | unbekanntes Recht, `billing.manage` als Zusatz, Admin-Paar getrennt, Abzug beim Inhaber |
| 403 | `forbidden` | keine Admin-Rolle im Bereich oder Rechte außerhalb der eigenen |
| 404 | `not_found` | Mitgliedschaft unbekannt oder in fremdem Verein |
| 409 | `conflict` | `expected` passt nicht mehr |

## POST /v1/invitations

Anfrage unverändert. Mit `player.invite` statt `member.invite` darf man Einladungen der Rolle `player` anlegen, sehen, erneut senden und zurückziehen, andere nicht.

## authz.membership_scopes()

Die Rollenlisten enthalten je Eintrag wie bisher den Rollennamen, oder bei Anpassungen:

```json
{ "role": "team_manager", "added": [], "removed": ["member.invite", "member.remove"] }
```

Die Web-App muss **vor oder mit** der Migration ausgerollt werden: die Übernahme des Bestands passt jeden Trainer an, ein alter Web-Stand kann dessen Sitzung dann nicht laden. Der neue Web-Stand versteht auch die alte Form.
