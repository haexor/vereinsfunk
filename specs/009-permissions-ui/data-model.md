# Datenmodell

Die einzige Änderung an der Datenbank: `set_membership_permissions` lehnt abgelaufene Aufgaben ab (Migration `2026123105`). Neu ist nur eine abgeleitete Sicht:

**Rechtestand einer Zuteilung**

| Feld | Bedeutung |
|---|---|
| `admin.on` | wirksam sind `member.invite` und `member.remove` |
| `permissions[].inTemplate` | die Vorlage enthält das Recht |
| `permissions[].on` | wirksam in dieser Zuteilung |
| `permissions[].lockedBecause` | `null`, `owner`, `expired` (abgelaufene Aufgabe), `foreign_rights`, `not_held` oder `module_off` |
| `otherAssignments` | die Person hat in derselben Gruppe weitere Aufgaben |

`locked` gilt in dieser Reihenfolge: abgelaufene Aufgabe; Inhaber; die Zuteilung enthält Rechte, die der Handelnde nicht hat; das Modul ist in der Gruppe nicht aktiv; der Handelnde hat das Recht selbst nicht.

`withPermission(grant, p, on)`: einschalten nimmt `p` aus `removed` und ergänzt es in `added`, wenn die Vorlage es nicht enthält; ausschalten nimmt es aus `added` und ergänzt `removed`, wenn die Vorlage es enthält. Der Admin-Schalter wendet das auf beide Rechte an.
