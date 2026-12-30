# Feature Specification: Oberfläche „Rechte vergeben“

**Feature Branch**: `009-permissions-ui`

**Created**: 2026-12-30

**Status**: Draft

**Input**: Paket 2 aus `plans/065-rechte-und-modulbuchung.md`

Begriffe wie in `specs/008-module-permissions`: **Geltungsbereich** ist der Verein, eine Abteilung oder eine Mannschaft. **Zuteilung** ist, was eine Person dort darf: eine Vorlage mit einzelnen Zusätzen und Abzügen. **Admin** ist, wer dort Mitglieder verwalten und Rechte vergeben darf.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Jemanden zum Mannschaftsadmin machen (Priority: P1)

Ein Admin wählt eine Mannschaft, sieht die Personen mit Zugang und schaltet bei einer Person „Mannschaftsadmin“ ein oder aus.

**Why this priority**: Neu ernannte Trainer sind keine Admins, und ohne diesen Schalter kann sie niemand in der App dazu machen.

**Independent Test**: Ein Vereinsadmin macht einen neuen Trainer zum Mannschaftsadmin; dieser kann danach ein Mitglied hinzufügen.

**Acceptance Scenarios**:

1. **Given** ein Admin und ein Trainer ohne Admin-Rolle, **When** er den Schalter einschaltet, **Then** steht an der Person „Mannschaftsadmin“ und sie darf sofort Mitglieder verwalten.
2. **Given** ein Mannschaftsadmin, **When** der Schalter bei ihm ausgeschaltet wird, **Then** darf er keine Mitglieder mehr verwalten, behält aber seine übrigen Rechte.
3. **Given** eine Abteilung oder der Verein als gewählte Gruppe, **When** ein Admin den Schalter nutzt, **Then** wirkt er als Abteilungs- oder Vereinsadmin.
4. **Given** ein Admin, **When** er den Schalter bei sich selbst ausschaltet, **Then** wird vorher nachgefragt, weil er die Seite danach nicht mehr nutzen kann.

---

### User Story 2 - Ein einzelnes Recht geben oder entziehen (Priority: P2)

Der Admin sieht bei einer Person alle Rechte, nach Bereichen gruppiert, mit ihrem Stand, und schaltet einzelne ein oder aus.

**Why this priority**: Das ist der eigentliche Nutzen des neuen Rechtemodells.

**Independent Test**: Ein Mannschaftsadmin gibt einem Spieler ein Recht, das er selbst hat, und nimmt es wieder weg.

**Acceptance Scenarios**:

1. **Given** ein Recht, das die Vorlage nicht enthält und der Admin selbst hat, **When** er es einschaltet, **Then** darf die Person die Aktion sofort.
2. **Given** ein Recht aus der Vorlage, **When** er es ausschaltet, **Then** ist es entzogen und als Abweichung von der Vorlage erkennbar.
3. **Given** ein Recht, das der Admin nicht hat, **When** er die Person ansieht, **Then** sieht er den Stand, kann ihn aber nicht ändern und erfährt warum.
4. **Given** ein Recht, dessen Modul in der Gruppe nicht aktiv ist, **When** er die Person ansieht, **Then** wird es nicht zum Schalten angeboten, mit Hinweis auf das Modul.
5. **Given** ein anderer Admin hat inzwischen geändert, **When** er speichert, **Then** wird nichts überschrieben, er sieht den neuen Stand und eine Erklärung.

---

### User Story 3 - Von der Person zu ihren Rechten (Priority: P3)

Auf der Personenseite führt jede Aufgabe zu den Rechten dieser Zuteilung und zeigt, ob die Person dort Admin ist und ob von der Vorlage abgewichen wird.

**Why this priority**: Bequemlichkeit; der Weg über die Gruppe reicht zum Arbeiten.

**Independent Test**: Von einer Personenseite aus wird ein Recht geändert, ohne die Person in einer Liste zu suchen.

**Acceptance Scenarios**:

1. **Given** eine Person mit angepasster Zuteilung, **When** ein Admin ihre Seite öffnet, **Then** sieht er an der Aufgabe „angepasst“ beziehungsweise „Admin“.
2. **Given** eine Aufgabe mit Abweichungen, **When** die Vorlage gewechselt wird, **Then** wird vorher gesagt, dass die Abweichungen dabei verfallen.

### Edge Cases

- Person ohne Konto: Sie hat keine Zuteilung; die Seite verweist auf die Einladung.
- Vereinsinhaber: Seine Rechte sind nicht abschaltbar.
- Abrechnung wird nicht als einzelnes Recht angeboten.
- Person mit mehreren Aufgaben in einer Gruppe: Jede Zuteilung wird einzeln gezeigt, mit Hinweis, dass ein Recht gilt, sobald eine davon es gibt.
- Eine Zuteilung enthält Rechte, die der Admin nicht hat: Sie ist nur lesbar.
- Wer in keiner Gruppe Admin ist, sieht den Menüpunkt nicht und erreicht die Seite nicht.
- Kleiner Bildschirm: Liste und Rechte stehen untereinander und bleiben mit dem Finger bedienbar.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Admins MÜSSEN eine Seite „Rechte vergeben“ erreichen, die je Gruppe, in der sie Admin sind, die Personen mit Zugang zeigt, mit Vorlage, Admin-Status und Hinweis auf Abweichungen.
- **FR-002**: Die Admin-Rolle MUSS dort mit einem eigenen Schalter gesetzt und entzogen werden können; er ändert keine anderen Rechte.
- **FR-003**: Einzelne Rechte MÜSSEN nach Bereich gruppiert, verständlich benannt und einzeln schaltbar sein.
- **FR-004**: Die Seite DARF nur anbieten, was die angemeldete Person wirklich darf; Gesperrtes bleibt sichtbar und wird begründet.
- **FR-005**: Rechte nicht aktiver Module DÜRFEN nicht schaltbar sein.
- **FR-006**: Jede Änderung MUSS gespeichert oder mit verständlicher Meldung abgelehnt sein; bei gleichzeitiger Änderung geht nichts unbemerkt verloren.
- **FR-007**: Vor dem Entziehen der eigenen Admin-Rolle MUSS nachgefragt werden.
- **FR-008**: Vor einem Vorlagenwechsel mit Abweichungen MUSS darauf hingewiesen werden, dass sie verfallen.
- **FR-009**: Die Vorlage für Trainer MUSS in der Oberfläche „Trainer“ heißen, nicht „Teamleitung“, damit sie nicht mit der Admin-Rolle verwechselt wird.
- **FR-010**: Die Seite MUSS mit Tastatur und auf dem Telefon bedienbar sein; jeder Schalter nennt seinen Stand auch ohne Farbe.

### Key Entities

- **Zuteilung**: wie in Paket 1; neu ist nur, dass die Oberfläche ihren Stand je Recht zeigt (aus der Vorlage, zusätzlich, abgezogen, für den Admin änderbar).

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Vom Menü aus macht ein Admin eine Person in höchstens vier Schritten zum Mannschaftsadmin.
- **SC-002**: Für 100 % der angebotenen Schalter gelingt das Speichern, solange sich inzwischen nichts geändert hat.
- **SC-003**: Kein Rechtekennzeichen in technischer Schreibweise ist in der Oberfläche sichtbar.
- **SC-004**: Die Seite ist bei 360 Pixel Breite ohne seitliches Scrollen bedienbar.

## Assumptions

- Grundlage ist der gezeigte Entwurf „Rechte vergeben“ (Personenliste links, Rechte rechts, Admin-Schalter oben).
- Gezeigt werden nur die heute vorhandenen Module; Training, Messenger und weitere bringen ihre Rechte später mit.
- Neue Personen einladen und Aufgaben vergeben bleibt auf den bestehenden Seiten.
- Das bestehende Aussehen der App bleibt; die neuen Farben bekommen einen eigenen Plan.
- Eigene Vorlagen je Verein und Sammeländerungen für mehrere Personen sind nicht Teil dieses Pakets.
