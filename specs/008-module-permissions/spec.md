# Feature Specification: Rechte je Person und Admin-Rollen

**Feature Branch**: `008-module-permissions`

**Created**: 2026-12-30

**Status**: Draft

**Input**: Paket 1 aus `plans/065-rechte-und-modulbuchung.md`

Begriffe: **Geltungsbereich** ist der Verein, eine Abteilung oder eine Mannschaft. **Zuteilung** ist, was eine Person in einem Geltungsbereich darf: eine Vorlage mit einzelnen Zusätzen und Abzügen. **Admin-Rolle** ist die davon getrennte Erlaubnis, in einem Geltungsbereich Rechte zu vergeben.

Dieses Paket bringt keine neue Oberfläche. Vergeben wird über die Schnittstelle, die Oberfläche folgt in Paket 2.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Nach der Umstellung darf jeder dasselbe wie vorher (Priority: P1)

Kein Mitglied merkt die Umstellung: Jede heutige Rolle wird zu einer Zuteilung mit denselben Rechten, Verwalter erhalten zusätzlich die passende Admin-Rolle.

**Why this priority**: Alles Weitere baut darauf auf, und ein Fehler hier öffnet oder sperrt Vereinsdaten.

**Independent Test**: Für jede heutige Rolle in jedem Geltungsbereich wird vor und nach der Umstellung verglichen, welche Aktionen erlaubt sind.

**Acceptance Scenarios**:

1. **Given** eine Person mit einer beliebigen heutigen Rolle, **When** der Bestand übernommen ist, **Then** ist für sie in jedem Geltungsbereich genau dasselbe erlaubt wie vorher.
2. **Given** ein heutiger `team_manager`, **When** der Bestand übernommen ist, **Then** hat er die Vorlage „Trainer“ und die Admin-Rolle seiner Mannschaft.
6. **Given** ein nach der Umstellung neu eingeladener oder ernannter Trainer, **When** er versucht, andere Rechte zu vergeben, **Then** wird das abgelehnt, bis ihm ein Admin die Admin-Rolle gibt.
3. **Given** eine befristete Mitgliedschaft, **When** sie übernommen ist, **Then** endet die Zuteilung zum selben Zeitpunkt.
4. **Given** eine Freigaberoute, die eine Rolle als Prüfer nennt, **When** der Bestand übernommen ist, **Then** wird derselbe Personenkreis zur Prüfung aufgefordert.
5. **Given** eine offene Einladung, **When** sie nach der Umstellung angenommen wird, **Then** erhält die Person die Rechte, die die Einladung vorher versprochen hat.

---

### User Story 2 - Ein Admin passt die Rechte einer Person an (Priority: P2)

Ein Admin gibt einer Person in seinem Bereich eine Vorlage und ergänzt oder entzieht einzelne Rechte. Er kann nie mehr weitergeben, als er selbst hat.

**Why this priority**: Das ist der eigentliche neue Nutzen.

**Independent Test**: Ein Mannschaftsadmin gibt einem Betreuer ein einzelnes zusätzliches Recht und nimmt es wieder weg; die betroffene Aktion wird erlaubt und wieder verweigert.

**Acceptance Scenarios**:

1. **Given** ein Admin mit einem Recht in seinem Bereich, **When** er es einer Person dort zusätzlich gibt, **Then** darf diese Person die Aktion sofort.
2. **Given** ein Admin ohne ein bestimmtes Recht, **When** er versucht, es zu vergeben, **Then** wird das abgelehnt und nichts geändert.
3. **Given** eine Person ohne Admin-Rolle, **When** sie versucht, Rechte zu vergeben oder zu entziehen, **Then** wird das abgelehnt, auch wenn sie die Rechte selbst hat.
4. **Given** ein Mannschaftsadmin, **When** er in einer anderen Mannschaft, der Abteilung oder einem anderen Verein vergeben will, **Then** wird das abgelehnt.
5. **Given** eine Vorlage, aus der ein Recht abgezogen ist, **When** die Person die Aktion versucht, **Then** wird sie verweigert, sofern keine andere Zuteilung das Recht gibt.

---

### User Story 3 - Die höhere Stufe setzt den Rahmen (Priority: P3)

Schaltet der Verein oder die Abteilung ein Modul für einen Bereich ab, wirken dessen Rechte dort sofort nicht mehr; die Zuteilungen bleiben erhalten.

**Why this priority**: Der Rahmen besteht heute schon je Modul; er muss auch für einzelne Rechte gelten.

**Independent Test**: Modul für eine Abteilung abschalten, Aktion einer Person einer ihrer Mannschaften prüfen, Modul wieder einschalten, erneut prüfen.

**Acceptance Scenarios**:

1. **Given** eine Person mit einem Modulrecht in einer Mannschaft, **When** die Abteilung das Modul nicht mehr freigibt, **Then** ist die Aktion verweigert.
2. **Given** dieselbe Person, **When** das Modul wieder freigegeben wird, **Then** gilt ihr Recht wieder ohne neue Vergabe.

---

### User Story 4 - Vergaben sind nachvollziehbar (Priority: P4)

Jede Vergabe, Änderung und jeder Entzug ist mit handelnder Person, betroffener Person, Geltungsbereich und Zeitpunkt festgehalten.

**Independent Test**: Vergeben und entziehen, danach beide Einträge im Audit finden.

**Acceptance Scenarios**:

1. **Given** eine erfolgreiche Änderung an einer Zuteilung oder Admin-Rolle, **When** das Audit gelesen wird, **Then** steht dort, wer was wann für wen geändert hat.

---

### Edge Cases

- Eine Person hat mehrere Zuteilungen, auch auf verschiedenen Stufen: Die Rechte addieren sich, ein Abzug wirkt nur auf seine eigene Zuteilung.
- Ein Admin verliert später ein Recht oder die Admin-Rolle: Seine früheren Vergaben bleiben bestehen.
- Eine Zuteilung enthält Rechte, die der handelnde Admin nicht hat: Er kann sie weder ändern noch entfernen.
- Der letzte Vereinsinhaber soll entfernt, herabgestuft oder befristet werden: wird abgelehnt.
- Eine Person entzieht sich selbst die Admin-Rolle: erlaubt, außer sie ist der letzte Vereinsinhaber.
- Zwei Admins ändern dieselbe Zuteilung gleichzeitig: Keine Änderung geht unbemerkt verloren.
- Eine Mannschaft oder Abteilung wird gelöscht: Ihre Zuteilungen verschwinden mit ihr.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Rechte einer Person MÜSSEN sich allein aus ihren Zuteilungen ergeben: Vorlage plus Zusätze minus Abzüge, je Geltungsbereich, über alle Zuteilungen addiert. Ein Recht auf höherer Stufe gilt wie heute auch darunter.
- **FR-002**: Die Admin-Rolle MUSS unabhängig von der Vorlage gesetzt und entzogen werden können. Eine Admin-Rolle allein gibt kein Modulrecht.
- **FR-003**: Nur Inhaber einer Admin-Rolle des Geltungsbereichs oder einer Stufe darüber DÜRFEN dort Zuteilungen oder Admin-Rollen ändern. Ausnahme: FR-005.
- **FR-004**: Niemand DARF ein Recht vergeben, entziehen oder abziehen, das er im Zielbereich nicht selbst hat. Ausnahme: Beim Entziehen zählt das Abrechnungsrecht nicht, damit die Vereinsverwaltung wie heute die Abrechnungsrolle entfernen kann.
- **FR-005**: Wer Spieler einladen darf, DARF diese Einladungen auch sehen, erneut senden und zurückziehen und dabei die Vorlage „Spieler“ vergeben, sofern er deren Rechte selbst hat. Heutige Einlademöglichkeiten bleiben bestehen.
- **FR-006**: Jede heutige Rolle MUSS sich als Vorlage, gegebenenfalls mit Admin-Rolle, mit denselben Rechten abbilden lassen. Die Vorlage „Trainer“ enthält keine Admin-Rolle.
- **FR-007**: Der Bestand einschließlich Befristungen und offener Einladungen MUSS so übernommen werden, dass niemand ein Recht verliert oder dazubekommt.
- **FR-008**: `organization_owner` und `organization_admin` MÜSSEN Vereinsadmin werden, `department_admin` Abteilungsadmin, `team_manager` Mannschaftsadmin.
- **FR-009**: Modulrechte MÜSSEN nur wirken, wo das Modul im Geltungsbereich aktiv ist. Rechte ohne Modul (Verwaltung des Rahmens) sind davon nicht betroffen.
- **FR-010**: Die Prüfung in der Anwendung und die Zugriffsregeln der Datenhaltung MÜSSEN zum selben Ergebnis kommen, belegt durch einen Test über alle Rechte.
- **FR-011**: Abrechnung bleibt an die heutigen Vereinsrollen gebunden und ist nicht einzeln vergebbar.
- **FR-012**: Jede Änderung an Zuteilungen und Admin-Rollen MUSS auditiert werden.
- **FR-013**: Der letzte Vereinsinhaber DARF weder entfernt noch herabgestuft oder befristet werden.
- **FR-014**: Keine Zuteilung DARF Vereine verbinden; Fremdzugriff MUSS durch positive und negative Tests ausgeschlossen sein.
- **FR-015**: Freigaberouten, die Rollen nennen, MÜSSEN weiter dieselben Personen erreichen.

### Key Entities

- **Recht**: eine einzelne erlaubte Aktion, gehört zu genau einem Modul oder zum Rahmen.
- **Vorlage**: benannte Sammlung von Rechten, vom Produkt vorgegeben.
- **Zuteilung**: Person, Geltungsbereich, Vorlage, Zusätze, Abzüge, optional Ablaufzeitpunkt.
- **Admin-Rolle**: Erlaubnis, in einem Geltungsbereich zu vergeben; endet mit der Zuteilung, an der sie hängt.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Für 100 % der Kombinationen aus heutiger Rolle, Geltungsbereich und Recht ist das Ergebnis vor und nach der Übernahme gleich.
- **SC-002**: Kein einziger Testfall erlaubt einer Person, mehr zu vergeben oder zu entziehen, als sie selbst hat.
- **SC-003**: Eine Änderung an Rechten oder Modulrahmen wirkt bei der nächsten Aktion der betroffenen Person, ohne neue Anmeldung.
- **SC-004**: Jede Änderung an Rechten ist im Audit auffindbar.

## Assumptions

- Vereine definieren in diesem Paket keine eigenen Vorlagen.
- Admins dürfen Admin-Rollen ihrer eigenen Stufe und darunter vergeben und entziehen, wie es die heutige Rangregel erlaubt.
- Der Vereinsinhaber bleibt eine besondere Rolle mit Abrechnung.
- Spieler anlegen, Spielerkonten, Buchung von Bundles und die Oberfläche „Rechte vergeben“ sind spätere Pakete.
- Neue Module (Training, Messenger, Card-Creator) bringen ihre Rechte und Vorlagen selbst mit.
