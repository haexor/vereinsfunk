# Research

## Zuteilungen auf den Mitgliedschaften

- **Entscheidung**: Spalten `added_permissions` und `removed_permissions` auf den drei Mitgliedschaftstabellen.
- **Gründe**: Befristung, RLS, zusammengesetzte Fremdschlüssel, Löschkaskaden, Einladungen und Freigaberouten bleiben. Der Bestand ist mit leeren Spalten bereits korrekt übernommen.
- **Verworfen**: eigene Tabellen für Zuteilungen. Sie verdoppeln Mitgliedschaften und verlangen eine Umstellung aller RLS-Regeln.

## Admin-Rolle

- **Entscheidung**: Admin ist, wer im Bereich `member.invite` und `member.remove` hat. Beide werden nur gemeinsam gesetzt oder entzogen.
- **Gründe**: Genau diese Rechte bewachen heute schon jede Vergabe. `department_admin` und die Vereinsleitung behalten sie in der Vorlage. Aus der Vorlage `team_manager` werden sie entfernt, damit ein neuer Trainer nicht automatisch Admin ist; bestehende Trainer und offene Trainer-Einladungen bekommen sie als Zusatz. Trainer- und Betreuer-Admins haben sie als Zusatz. Das Rechtepaar allein gibt kein Modulrecht.
- **Verworfen**: eigene Admin-Tabelle oder Spalte. Jede Prüfung müsste zusätzlich sie fragen.
- **Folge**: Die Admin-Rolle endet mit der Zuteilung. Die Spezifikation ist in FR-002 entsprechend gefasst.

## Trainer ohne Admin-Rolle

- **Entscheidung**: neues Recht `player.invite` für `team_manager`, `department_admin` und Vereinsleitung. Es erlaubt das Einladen mit der Vorlage „Spieler“ und das Lesen der Mitgliederliste der Mannschaft, die heute an `member.invite` hängt.

## Vergeben und Entziehen

- **Entscheidung**: Vergeben, Ändern und Entziehen nur, wenn die wirksamen Rechte der betroffenen Zuteilung vorher und nachher Teilmenge der eigenen im Zielbereich sind. `organization_owner` bleibt über diesen Weg nicht vergebbar. Ränge entfallen.
- **Ausnahme beim Entziehen**: `billing.manage` zählt nicht mit. Sonst könnte ein `organization_admin` keinen `billing_admin` mehr entfernen, was er heute darf.
- **Verworfen**: Ränge zusätzlich behalten. Sie verbieten nichts, was die Teilmengenregel erlaubt und gewollt ist.

## Grenzen der Anpassungen

- Zusätze und Abzüge enthalten nur bekannte Rechte; `billing.manage` ist nie Zusatz (FR-011).
- Ein `organization_owner` hat keine Abzüge (FR-013).
- Ein Rollenwechsel setzt die Anpassungen zurück.

## Schutz der neuen Spalten

- **Entscheidung**: `authenticated` darf in Mitgliedschaften nur noch die bisherigen Spalten einfügen. Heute gilt das Einfügerecht für die ganze Tabelle; damit könnte sich jemand beim Einfügen Zusatzrechte mitgeben.
- Beim Entfernen, Befristen und Rollenwechsel zählen die wirksamen Rechte der betroffenen Zuteilung, nicht nur ihr Rollenname.

## Gleichzeitige Änderungen

- **Entscheidung**: Die Anfrage nennt den gelesenen Stand. Weicht er ab, wird mit 409 abgelehnt.

## Modulrahmen

- Unverändert. Die API prüft das Modul bei jedem Recht; in SQL prüfen es PlayerBoard und Matchspace. Beiträge sind in SQL heute nicht modulgeprüft, das bleibt so und ist nicht Teil dieses Pakets.
