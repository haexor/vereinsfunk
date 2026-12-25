# ADR-004: Private Medienobjekte

Status: angenommen · 2. August 2026

Rohmedien, Render-Ergebnisse und Brand Assets liegen in getrennten privaten Buckets. Objektpfade beginnen mit dem Organisations- und Abteilungsscope, sind aber nicht selbst die Sicherheitsgrenze. RLS oder kurzlebige Signed URLs entscheiden über Zugriff.

## Nachtrag 25. Dezember 2026: Mannschaft als Arbeitsbereich

Wer nur eine Rolle in einer Mannschaft hat, sieht dort eigene Uploads und Medien an Beiträgen der Mannschaft (Recht `post.create`), nicht die Medien der Abteilung. `media_assets.team_id` hält fest, in welchem Bereich ein Medium entstanden ist. Liest die API ein Medium über die Service Role, prüft sie im Bereich einer Mannschaft vorher mit dem Client der Person, ob es für sie sichtbar ist (`areMediaAssetsVisible`).
