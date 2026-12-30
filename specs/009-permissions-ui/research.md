# Entscheidungen

| Frage | Entscheidung | Verworfen, weil |
|---|---|---|
| Liste und Rechte nebeneinander wie im Entwurf? | Liste, dann eigene Seite je Zuteilung | `DESIGN.md` kennt kein zweispaltiges Layout; auf dem Telefon stünde ohnehin alles untereinander |
| Wo wählt man die Gruppe? | Oben, wie überall | `DESIGN.md`: nie eine eigene Gruppenwahl auf der Seite |
| Wer entscheidet, was schaltbar ist? | Die API je Recht | Die Oberfläche müsste Rechte- und Modulregeln nachbauen |
| Speichern | jeder Schalter sofort, mit erwartetem Stand | ein Sammel-„Speichern“ erhöht die Konflikte und weicht von `GroupRules` ab |
| Welche Rechte je Ebene? | `organization.manage` nur am Verein; `department.manage` und `integration.manage` nicht an Mannschaften; `billing.manage` nie; das Admin-Paar nur als Schalter | sonst stehen dauerhaft gesperrte Zeilen da |
