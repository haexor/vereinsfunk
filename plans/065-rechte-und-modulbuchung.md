# Plan 065: Rechte und Modulbuchung

Stand: 2026-12-30. Entwurf, noch nicht in Arbeitspakete mit Spezifikationen zerlegt.

## Ziel

Ein Verein bucht einzelne Module oder Bundles und bestimmt selbst, wer was darf, bis zur einzelnen Person. Die Oberfläche dazu zeigt der [Entwurf](https://claude.ai/artifact/S9A3DrHyDQ8atAxYh4cHpR) („Rechte vergeben“, „Geführte Einrichtung“).

## Ausgangslage

- Module sind ein Enum (`public.app_module`). Wirksam ist die Schnittmenge aus Tarif, Verein, Abteilung und Mannschaft (Paket 051). Eine untere Ebene kann nur abwählen.
- Rechte hängen an festen Rollen je Verein, Abteilung und Mannschaft. Rolle und Rechte stehen doppelt, in `packages/authorization` und in SQL.
- Vergeben darf man nur Rechte, die man selbst hat (`authz.can_assign_role`).
- `team_manager` ist Trainer und Verwalter in einem.

## Entscheidungen

### Rahmen und Vergabe

| Stufe | Wer verteilt | Was verteilt wird |
|---|---|---|
| Buchung | Verein bucht | Module oder Bundles |
| Verein | Vereinsadmin | welche Abteilung welche Module nutzt |
| Abteilung | Abteilungsadmin | welche Mannschaft welche davon nutzt |
| Mannschaft | Mannschaftsadmin | welche Person was darf |

- Eine höhere Stufe legt nur den Rahmen fest. Sie gibt niemandem ein Recht.
- Der Rahmen gilt je Modul, nicht je einzelnem Recht. Wie heute erbt eine Ebene ohne eigene Auswahl alle Module von oben.
- Entzug wirkt sofort bis zur Person. Zuteilungen darunter bleiben gespeichert und gelten wieder, wenn das Modul zurückkommt.
- Vereins- und Abteilungsadmins dürfen in ihrem Bereich auch direkt an Personen vergeben, etwa an einen Kassenwart ohne Mannschaft.
- Rechte vergeben dürfen nur Vereins-, Abteilungs- und Mannschaftsadmins. Die einzige Ausnahme ist die Vorlage „Spieler“ beim Anlegen eines Spielerkontos.
- **Mannschaftsadmin ist eine eigene Rolle.** Ein Trainer ist es nicht automatisch.

### Rechte und Vorlagen

- Jedes Modul bringt seine Rechte und Vorlagen mit (Trainer, Betreuer, Spieler).
- Eine Zuteilung besteht aus Person, Geltungsbereich (Verein, Abteilung oder Mannschaft), Vorlage und einzelnen Zusätzen oder Abzügen.
- Wirksam ist: Rechte der Vorlage plus Zusätze minus Abzüge, beschränkt auf die dort verfügbaren Module. Mehrere Zuteilungen einer Person addieren sich; ein Abzug wirkt nur auf seine eigene Zuteilung.
- **Niemand vergibt mehr, als er selbst hat.** Ein Admin kann nur Rechte weitergeben, die er im Zielbereich selbst besitzt. Das ist die heutige Regel (`authz.can_assign_role`), jetzt je einzelnem Recht.
- Der Vereinsadmin hat alle Rechte der gebuchten Module. Wer einen Abteilungs- oder Mannschaftsadmin ernennt, gibt ihm damit auch die Rechte, die er weiterverteilen soll. Die Admin-Rolle allein bringt keine Modulrechte mit.
- Verliert ein Admin später ein Recht, bleiben seine früheren Vergaben bestehen.
- Abrechnung ist nicht Teil der Modulrechte und bleibt an die heutigen Vereinsrollen gebunden.
- Module und Rechte bleiben Code. In der Datenbank stehen nur Zuteilungen.

### Spielerkonten

- Jeder Spieler bekommt ein eigenes Konto. Trainer, Abteilungsadmins und Vereinsadmins legen es an, Mannschaftsadmins ebenso. Die Eltern richten nichts ein.
- Die Erlaubnis der Eltern steht im Vertrag mit dem Verein. Die App holt sie nicht gesondert ein; sie speichert beim Konto, dass sie vorliegt, wer das bestätigt hat und wann.
- Die Erlaubnis betrifft Minderjährige. Entfällt sie, sperrt ein Admin das Konto.
- Das Anlegen ist ein eigenes Recht. Admins haben es in ihrem Bereich, Trainer über die Vorlage „Trainer“. Beim Anlegen wird die Vorlage „Spieler“ vergeben, und auch hier nur, soweit die anlegende Person deren Rechte selbst hat. Trainer können sonst nichts vergeben.
- Kinder ohne E-Mail-Adresse melden sich mit einem einmaligen QR-Code an, den die anlegende Person erzeugt. Danach bleibt das Gerät angemeldet.
- Den QR-Code gibt es nur für Konten ohne E-Mail-Adresse. Er gilt einmal und nur kurz. Ein neuer Code meldet alle früheren Geräte ab, und jede Ausstellung wird mit ausstellender Person auditiert. Ein Admin kann die Geräte eines Kontos jederzeit abmelden.
- **Restrisiko:** Wer den Code erzeugt, kann sich selbst damit als das Kind anmelden. Vor dem Messenger ist zu klären, wie das verhindert oder für das Kind sichtbar wird.

### Buchung

- Ein Produkt ist ein Modul oder ein Bundle. Gebucht sind alle Module aus allen Produkten des Vereins.
- Preise und Bundles sind offen. Bis dahin ist alles kostenlos.

## Sicherheit

- Jede Zuteilung trägt `organization_id` und ist über zusammengesetzte Fremdschlüssel an ihren Mandanten gebunden.
- RLS mit positiven und negativen Isolationstests. Die Prüfung in API und SQL liest dieselbe Quelle.
- Jede Vergabe und jeder Entzug wird auditiert.
- Der letzte Vereinsadmin kann weder entfernt noch herabgestuft werden.
- Vor Paket 1 ein ADR zum neuen Rechtemodell.

## Übernahme des Bestands

Niemand verliert durch die Umstellung ein Recht. Neu dazu kommt nur das Anlegen von Spielerkonten.

- Heutige Rollen werden zu Vorlagen mit denselben Rechten.
- `organization_owner` und `organization_admin` werden zusätzlich Vereinsadmin, `department_admin` zusätzlich Abteilungsadmin.
- `team_manager` wird zu „Trainer“ plus Mannschaftsadmin. Wer nur Trainer sein soll, dem nimmt der Verein die Admin-Rolle danach weg.

## Reihenfolge

| Paket | Inhalt | Fertig, wenn |
|---|---|---|
| 1 | Zuteilungen, Vorlagen, Prüfung in SQL und API, Übernahme | Alle heutigen Rechtetests sind grün, Fremdzugriff ist getestet ausgeschlossen |
| 2 | Oberfläche „Rechte vergeben“, Rolle Mannschaftsadmin | Ein Mannschaftsadmin vergibt und entzieht ein einzelnes Recht |
| 3 | Spielerkonten durch Trainer und Admins, Anmeldung per QR-Code | Ein Trainer und ein Abteilungsadmin legen je ein Konto an, ein Kind ohne E-Mail meldet sich damit an |
| 4 | Buchung von Modulen und Bundles | Ein gebuchtes Bundle schaltet seine Module frei |

Die geführte Einrichtung und die neuen Farben bekommen einen eigenen Plan. Neue Module (Training aus Plan 064, Messenger, Card-Creator) setzen auf Paket 1 auf.

## Offene Entscheidungen

- Wie kommt ein Kind nach Gerätewechsel wieder hinein? Vorgesehen ist ein neuer QR-Code vom Trainer oder Admin.
- Wie bestätigt ein neuer Verein, dass seine Verträge die Erlaubnis enthalten?
- Wie wird verhindert, dass jemand mit einem QR-Code unbemerkt das Konto eines Kindes nutzt? Spätestens vor dem Messenger zu entscheiden.
- Preise und Bundles.
