# Feature Specification: Card Creator

**Feature Branch**: `012-card-creator`

**Created**: 2026-12-30

**Status**: Draft

**Input**: Betreiber: "Ich möchte gerne IFA Card Creator in Vereinsfunk übernehmen. Das sollte aber einfach nur Card Creator heißen und ein neues Modul in Vereinsfunk werden." Entscheidungen dazu: Erste Version mit Karten anlegen, bearbeiten, versionieren und als Bild herunterladen. Eigene Rahmen, Vereine können zusätzlich eigene Rahmen hochladen. Verschiedene Kartentypen nach Stufe, Anlass und Rolle. Trainer und Leitung bearbeiten, Spieler sehen an. Bisherige Werte und Fotos werden importiert. Aufbau auf dem neuen Rechtemodell (specs/008).

Der Card Creator macht aus den Personen einer Mannschaft Sammelkarten im Stil des Vereins. Begriffe: **Karte** gehört zu einer Person in einer Mannschaft. **Entwurf** ist der bearbeitbare Stand. **Version** ist ein gespeicherter, unveränderlicher Stand. **Rahmen** ist das Hintergrunddesign.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Eine Spielerkarte erstellen und herunterladen (Priority: P1)

Ein Trainer wählt einen Spieler seiner Mannschaft, lädt ein Foto hoch, stellt es frei, richtet es aus, setzt Position und Werte, speichert eine Version und lädt die Karte als Bild herunter.

**Why this priority**: Das ist der Nutzen des Moduls und allein vorführbar.

**Independent Test**: Für einen Kaderspieler mit Einwilligung eine Karte anlegen, speichern, herunterladen und das Bild mit der Vorschau vergleichen.

**Acceptance Scenarios**:

1. **Given** ein Spieler mit gültiger Foto-Einwilligung, **When** der Trainer ein Foto wählt und freistellen lässt, **Then** sieht er das Ergebnis und kann es übernehmen oder beim Original bleiben.
2. **Given** sechs gesetzte Werte, **When** der Gesamtwert nicht von Hand gesetzt ist, **Then** wird er passend zur Position vorgeschlagen und die Stufe Bronze (bis 64), Silber (65 bis 74) oder Gold (ab 75) bestimmt.
3. **Given** ein Torwart, **When** die Karte bearbeitet wird, **Then** tragen die sechs Werte die Torwartbezeichnungen.
4. **Given** ein Entwurf, **When** der Trainer die Seite verlässt und wiederkommt, **Then** ist der Stand erhalten.
5. **Given** eine gespeicherte Version, **When** der Trainer weiter ändert und erneut speichert, **Then** entsteht eine neue Version und die frühere bleibt unverändert.
6. **Given** eine Person ohne gültige Foto-Einwilligung, **When** der Trainer die Karte bearbeitet, **Then** kann er kein Foto hinzufügen, erfährt den Grund und kann die Karte mit Platzhalter speichern.

---

### User Story 2 - Karten der Mannschaft ansehen (Priority: P2)

Spieler sehen die gespeicherten Karten ihrer Mannschaft mit ihrem Verlauf und laden sie herunter.

**Why this priority**: Die Karten sollen bei den Spielern ankommen.

**Independent Test**: Als Spieler anmelden, Übersicht öffnen, eine Karte herunterladen, Bearbeiten versuchen.

**Acceptance Scenarios**:

1. **Given** ein Spielerkonto, **When** es den Card Creator öffnet, **Then** sieht es eine durchsuchbare Liste der Personen mit gespeicherten Karten und deren Anzahl, und je Karte alle gespeicherten Versionen nach Datum, keine Entwürfe.
2. **Given** ein Spielerkonto, **When** es eine Karte ändern, speichern oder löschen will, **Then** wird das abgelehnt.
3. **Given** eine Person ohne Recht an der Mannschaft, **When** sie eine Karte aufruft, **Then** erfährt sie weder Inhalt noch Existenz.

---

### User Story 3 - Anlass- und Rollenkarten (Priority: P3)

Ein Trainer erstellt zu besonderen Anlässen eine Anlasskarte oder eine Karte für Trainer und Betreuer.

**Why this priority**: Macht das Modul über die Saison interessant, setzt aber die Spielerkarte voraus.

**Independent Test**: Je eine Karte jedes Typs anlegen, speichern und herunterladen.

**Acceptance Scenarios**:

1. **Given** eine Spielerkarte, **When** der Trainer den Typ Neuzugang, Spieler des Spiels, Torschützenkönig, Jubiläum oder Saisonabschluss wählt, **Then** wechselt das Design und eine Zeile zum Anlass ist ausfüllbar.
2. **Given** ein Trainer oder Betreuer, **When** seine Karte angelegt wird, **Then** hat sie Foto, Name, Funktion und "seit", aber keine Werte.

---

### User Story 4 - Eigene Rahmen hochladen (Priority: P4)

Der Verein lädt eigene Rahmenbilder nach einer Schablone hoch und wählt die Schriftfarbe.

**Independent Test**: Rahmen hochladen, auf eine Karte anwenden, herunterladen. Ein anderer Verein sieht ihn nicht.

**Acceptance Scenarios**:

1. **Given** die bereitgestellte Schablone, **When** ein Bild mit passendem Seitenverhältnis hochgeladen und die Rechte daran bestätigt werden, **Then** steht der Rahmen im Verein zur Auswahl.
2. **Given** ein Bild mit falschem Format, Seitenverhältnis oder zu kleiner Auflösung, **When** es hochgeladen wird, **Then** wird es mit Begründung abgelehnt.
3. **Given** ein Rahmen, den gespeicherte Versionen verwenden, **When** er entfernt wird, **Then** ist er nicht mehr wählbar, die Versionen bleiben darstellbar.

---

### User Story 5 - Kader aus dem IFA Card Studio übernehmen (Priority: P5)

Ein Berechtigter lädt den JSON-Export des Studios hoch, ordnet die Spieler Personen der Mannschaft zu und erhält Entwürfe mit Position, Werten und Foto.

**Why this priority**: Einmalige Arbeitserleichterung für den Bestand eines Vereins.

**Independent Test**: Export mit drei Spielern importieren, zwei zuordnen, einen überspringen.

**Acceptance Scenarios**:

1. **Given** eine gültige Exportdatei, **When** sie hochgeladen wird, **Then** werden die Spieler gezeigt und gleiche Namen als Zuordnung vorgeschlagen, die bestätigt werden muss.
2. **Given** ein nicht zugeordneter Spieler, **When** importiert wird, **Then** wird nichts von ihm gespeichert.
3. **Given** eine zugeordnete Person ohne Foto-Einwilligung, **When** importiert wird, **Then** werden Position und Werte übernommen, das Foto nicht.
4. **Given** eine bestehende Karte der Person, **When** importiert wird, **Then** wird sie nicht ohne Bestätigung überschrieben.

### Edge Cases

- Eine Einwilligung wird widerrufen: Das Foto verschwindet aus Entwurf und allen Versionen; die Karte zeigt den Platzhalter. Bereits heruntergeladene Dateien kann Vereinsfunk nicht zurückholen.
- Das Gerät kann nicht freistellen: Hinweis, und das Foto lässt sich unverändert oder als bereits freigestelltes Bild verwenden.
- Zwei Trainer bearbeiten denselben Entwurf: Keine Änderung geht unbemerkt verloren.
- Eine Person verlässt die Mannschaft oder tritt aus: Ihre Karten sind für Spieler nicht mehr sichtbar.
- Eine Person wird gelöscht: Karten, Versionen und Fotos werden mitgelöscht.
- Sehr lange Namen oder Anlasszeilen: Die Karte bleibt lesbar, nichts läuft über den Rand.
- Das Modul wird abgeschaltet: Karten sind nicht erreichbar, bleiben aber erhalten.

## Requirements *(mandatory)*

### Functional Requirements

**Modul und Rechte**

- **FR-001**: Card Creator MUSS ein Modul sein wie die bestehenden, freigeschaltet über den Tarif und abwählbar je Verein, Abteilung und Mannschaft.
- **FR-002**: Es MUSS die Rechte "Karten ansehen" und "Karten bearbeiten" geben. Vereinsleitung, Abteilungsleitung und Trainer haben beide in ihrem Bereich, Spieler nur "ansehen". Beide sind je Person vergebbar und entziehbar (specs/008).
- **FR-003**: "Ansehen" allein DARF nur gespeicherte Versionen zeigen, diese aber alle. Entwürfe brauchen "bearbeiten".
- **FR-003a**: Die Startseite DARF keine Karten zeichnen. Sie listet die Personen der Mannschaft mit der Zahl ihrer Karten und lässt nach Namen suchen. Karten erscheinen erst in der Sammlung einer Person, jüngste zuerst.
- **FR-003b**: Eine Person MUSS beliebig viele Karten haben können, auch mehrere desselben Typs. Der Typ steht beim Anlegen fest. Eine neue Karte übernimmt Werte und Foto der jüngsten.
- **FR-003c**: Wer Karten bearbeitet, MUSS eine Karte samt ihren Versionen nach Bestätigung löschen können.
- **FR-004**: Jede Karte MUSS genau einem Verein und einer Mannschaft gehören; Zugriffe darüber hinaus MÜSSEN ausgeschlossen sein.

**Karten**

- **FR-005**: Es MUSS die Kartentypen Spieler (Stufe automatisch), die fünf Anlässe aus User Story 3 sowie Trainer und Betreuer geben, jeder mit eigenem Design.
- **FR-006**: Spielerkarten MÜSSEN Name, Position, Gesamtwert und sechs Werte tragen: im Feld Tempo, Schuss, Passen, Dribbling, Verteidigung, Körper; im Tor Hechten, Fangen, Abschlag, Reflexe, Tempo, Stellungsspiel. Alle Werte liegen zwischen 1 und 99.
- **FR-007**: Karten MÜSSEN Wappen und Farben aus der Vereinsmarke übernehmen.
- **FR-008**: Entwürfe MÜSSEN automatisch gespeichert werden.
- **FR-009**: Versionen MÜSSEN unveränderlich sein. Berechtigte DÜRFEN eine Version nach Bestätigung löschen.
- **FR-010**: Vorschau und heruntergeladenes Bild MÜSSEN übereinstimmen. Das Bild MUSS für einen Ausdruck von 10 cm Breite mit 300 dpi reichen und transparente Ecken haben.
- **FR-010a**: Jedes mitgelieferte Design MUSS einen eigenen bewegten Effekt haben, der auf Maus und Neigung reagiert. Wer im System reduzierte Bewegung eingestellt hat, sieht ein Standbild.
- **FR-010b**: Jede Karte MUSS sich zusätzlich als kurzes Video in Endlosschleife (MP4, 5 Sekunden, 1080 × 1440) laden lassen. Es wird auf dem Gerät erstellt.

**Fotos und Datenschutz**

- **FR-011**: Ein Foto DARF nur bei gültiger Foto-Einwilligung der Person gespeichert und gezeigt werden.
- **FR-012**: Fotos MÜSSEN privat gespeichert werden. Zum Freistellen DARF kein Foto an einen fremden Dienst gehen.
- **FR-013**: Anlegen, Speichern und Löschen von Versionen, das Löschen von Karten, das Hochladen und Entfernen von Rahmen und der Import MÜSSEN auditiert werden.

**Rahmen**

- **FR-014**: Die mitgelieferten Designs MÜSSEN eigene sein und eine frei nutzbare Schrift verwenden. Rahmen, Schriften und Logos von EA oder Kartendatenbanken DÜRFEN NICHT ausgeliefert werden.
- **FR-015**: Eigene Rahmen MÜSSEN vereinsweit gelten, eine Rechtebestätigung mit Person und Zeitpunkt verlangen und feste Textpositionen nach der Schablone verwenden. Nur die Schriftfarbe ist wählbar.

**Import**

- **FR-016**: Der Import MUSS die Datei vollständig prüfen, bevor etwas gespeichert wird, und DARF keine Adressen aus der Datei laden.
- **FR-017**: Der Import MUSS je Spieler nur Foto, Position, die sechs Werte und den Gesamtwert übernehmen; Rahmen, Logos, Länderangaben und Versionen des Studios werden verworfen.

### Key Entities

- **Karte**: Person in einer Mannschaft mit Typ, Entwurf und Versionen. Eine Person hat beliebig viele.
- **Version**: unveränderlicher Stand mit allen angezeigten Angaben, Verweis auf Foto und Rahmen, Zeitpunkt und Ersteller.
- **Kartenfoto**: privates Bild einer Person mit Ausschnitt und freigestellter Fassung.
- **Rahmen**: mitgeliefert oder vom Verein hochgeladen, mit Schriftfarbe und Rechtebestätigung.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Ein Trainer ohne Einführung erstellt und lädt eine erste Karte in unter fünf Minuten herunter.
- **SC-002**: Das Freistellen eines Fotos dauert auf einem aktuellen Mittelklasse-Telefon nach dem ersten Laden höchstens 30 Sekunden.
- **SC-003**: Kein Zugriffsversuch über Vereins- oder Mannschaftsgrenzen liefert Inhalte oder Hinweise auf deren Existenz.
- **SC-004**: Nach einem Widerruf zeigt beim nächsten Aufruf keine Karte mehr das Foto.
- **SC-005**: Der Kader aus dem Studio (17 Spieler) ist in unter 15 Minuten importiert.

## Assumptions

- Aufbau auf specs/008 (Rechte je Person) und specs/010 (Personen nur im Verein), beide in `main`.
- Eine Karte bekommt nur, wer der Mannschaft unter "Mitglieder" zugeordnet ist (specs/010); das gilt auch für Trainer und Betreuer. Der Card Creator legt keine Personen an.
- Personen, Mannschaften, Marke, Einwilligungen und Medienablage kommen aus Vereinsfunk; der Import legt keine Personen an.
- Der Import liest die Felder, die der JSON-Export des Studios heute schreibt.
- Ein Entwicklungs-Skill beschreibt vor den ersten Designs Maße, Zonen, Farbregeln und die Prüfung am fertigen Bild; er ist Teil der Umsetzung, nicht des Produkts.
- Kann der Browser kein Video erstellen, bleibt das Bild als Download.
- Nicht enthalten: GIF, Präsentationsvideos wie im Studio (Vereinswechsel, Upgrade), Mannschaftsposter, Druck-PDF, öffentliche Links, Ablegen der Karte als Social-Media-Beitrag, ein Positionseditor für Rahmen.
- Die Oberfläche ist deutsch.
