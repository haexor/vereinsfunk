# Contract: neue Absagen

| Route | Status | `error` |
|---|---|---|
| `POST /v1/publications/:id/execute` | 409 | `approval_invalidated`, `version_not_current` |
| Neuauflösung und Entscheidung einer Freigabe | 409 | `version_not_current`, `stage_not_open` |
| `POST …/candidates/:id/accept` | 409 | `invalid_status` |
| `POST /v1/consent-requests` | 422 | `person_without_department` |
| `PATCH` Abteilung oder Mannschaft (Reaktivieren) | 409 | `structure_limit_reached` |
| Rolle ändern | 409 | `already_a_member` |
| Stilprofil anlegen oder ändern | 409 | `slug_taken` |

Erfolgsantworten bleiben unverändert.
