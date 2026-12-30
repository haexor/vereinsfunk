# Schnittstellen

## GET /v1/memberships/:scope/:membershipId/permissions

Erfordert `member.invite` im Bereich der Zuteilung.

```json
{
  "membershipId": "…",
  "scope": "team",
  "scopeId": "…",
  "userId": "…",
  "displayName": "Sam Koch",
  "role": "team_manager",
  "added": [],
  "removed": [],
  "otherAssignments": false,
  "admin": { "on": false, "lockedBecause": null },
  "permissions": [
    { "permission": "training.manage", "module": "playerboard", "inTemplate": true, "on": true, "lockedBecause": null }
  ]
}
```

| Status | `error` | Wann |
|---|---|---|
| 403 | `forbidden` | keine Admin-Rolle im Bereich |
| 404 | `not_found` | unbekannt oder fremder Verein |

## PATCH

Unverändert (`specs/008-module-permissions/contracts/api.md`). `expected` sind `added` und `removed` aus der letzten Antwort.
