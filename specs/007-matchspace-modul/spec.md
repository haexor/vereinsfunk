# Feature Specification: Matchspace als Modul

**Feature Branch**: `feat/matchspace-module`

**Created**: 2026-12-25

**Status**: Draft

**Input**: Betreiber: "Ich möchte gerne eine schöne Web-UI für Matchspace anlegen. Über die UI möchte ich später Nutzer verwalten können, Videos hochladen und verarbeiten können. Das Produkt soll ein SaaS werden, das ich betreiben werde und per Monatsabo anbiete." Entscheidungen dazu: Matchspace wird ein Modul in Vereinsfunk und nutzt dessen Konten, Rollen und Tarife. Kunde ist der Verein. Ergebnis ist das ganze Spiel in 3D. Gegner, Datum und Spielernamen dürfen aus Vereinsfunk kommen, aber nur als Beschriftung. Das Aussehen folgt dem klickbaren Entwurf vom 25.12.2026, den der Betreiber für gut befunden hat.

Matchspace macht aus der Videoaufnahme eines Fußballspiels ein animiertes 3D-Spiel, in dem man sich frei bewegen kann. Diese Spezifikation beschreibt, was Vereine und der Betreiber davon in Vereinsfunk sehen und tun. Die Berechnung selbst ist ein eigenes Vorhaben im Projekt Matchspace (siehe Annahmen).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Ein fertiges Spiel in 3D ansehen (Priority: P1)

Eine Trainerin öffnet unter "Spiele" ein fertiges Spiel. Sie spielt es ab, springt auf der Zeitleiste und wechselt die Kamera. Sie wählt einen Spieler aus, verfolgt ihn oder sieht das Spiel aus seiner Sicht.

**Why this priority**: Das ist der Nutzen, für den ein Verein bezahlt. Mit einem vom Betreiber bereitgestellten Spiel lässt er sich schon vorführen, bevor Upload und Berechnung angebunden sind.

**Independent Test**: Ein fertig berechnetes Spiel für eine Mannschaft hinterlegen, als Trainerin öffnen und jede Kamera sowie die Spielerauswahl benutzen, am Rechner und am Telefon.

**Acceptance Scenarios**:

1. **Given** ein fertiges Spiel der eigenen Mannschaft, **When** die Trainerin es öffnet, **Then** sieht sie Spielfeld, Spieler und Ball und kann abspielen, anhalten, das Tempo ändern und zu jeder Stelle springen.
2. **Given** ein geöffnetes Spiel, **When** sie die Kamera wechselt, **Then** stehen Fernsehen, Frei, Verfolgen, Spielersicht und Oben zur Wahl.
3. **Given** die Kamera "Verfolgen" oder "Spielersicht", **When** sie einen Spieler über Auswahlfeld, Spielerliste oder Klick auf die Figur wählt, **Then** folgt die Kamera diesem Spieler. Die Spieler beider Mannschaften sind wählbar.
4. **Given** noch kein gewählter Spieler, **When** sie auf "Verfolgen" wechselt, **Then** ist der Spieler gewählt, der dem Ball am nächsten ist.
5. **Given** eine Person ohne Rechte an dieser Mannschaft, **When** sie die Adresse des Spiels aufruft, **Then** erfährt sie weder Inhalt noch Existenz des Spiels.
6. **Given** ein Gerät, das die 3D-Ansicht nicht darstellen kann, **When** das Spiel geöffnet wird, **Then** erklärt ein Hinweis den Grund, statt eine leere Fläche zu zeigen.

---

### User Story 2 - Ein Spiel hochladen (Priority: P1)

Ein Trainer lädt die Aufnahme eines Spiels hoch: eine Datei, zwei Halbzeiten oder mehrere Kameras. Er wählt das Spiel aus dem Spielplan oder trägt Gegner und Datum ein, bestätigt die Einwilligungen und startet die Berechnung.

**Why this priority**: Ohne eigenen Upload müsste der Betreiber jedes Video von Hand entgegennehmen.

**Independent Test**: Eine Aufnahme von mehreren Gigabyte hochladen, die Verbindung zwischendurch trennen, fortsetzen und prüfen, dass das Spiel als Auftrag erscheint.

**Acceptance Scenarios**:

1. **Given** ein Trainer mit Uploadrecht, **When** er Videos auswählt, ein Spiel angibt und die Einwilligungen bestätigt, **Then** startet der Upload, und danach erscheint das Spiel unter "Spiele" als "In Arbeit".
2. **Given** ein laufender Upload, **When** die Verbindung abbricht, **Then** wird er bei erneuter Verbindung fortgesetzt und beginnt nicht von vorn.
3. **Given** ein Spiel aus dem Spielplan, **When** es gewählt wird, **Then** sind Gegner, Datum und Mannschaft ausgefüllt und bleiben änderbar.
4. **Given** fehlende Angaben oder Einwilligungen, **When** er das Formular ansieht, **Then** steht dort, was noch fehlt, und die Berechnung lässt sich nicht starten.
5. **Given** ein ausgeschöpftes Monatskontingent, **When** er ein Spiel hochladen will, **Then** erfährt er das, bevor Daten übertragen werden.
6. **Given** eine Datei, die kein lesbares Video ist, **When** sie geprüft wird, **Then** erfährt er den Grund, und das Kontingent wird nicht belastet.

---

### User Story 3 - Die Berechnung verfolgen (Priority: P1)

Der Trainer sieht, wie weit sein Spiel ist. Fertige Abschnitte von fünf Minuten kann er sofort ansehen, auch wenn der Rest noch rechnet. Braucht die Berechnung eine Auskunft, stellt sie eine Rückfrage.

**Why this priority**: Die Berechnung dauert lange. Ohne sichtbaren Fortschritt wirkt das Produkt kaputt.

**Independent Test**: Einen Auftrag mit simuliertem Fortschritt, einer Rückfrage und einem Fehler durchlaufen lassen und die Anzeige jeweils prüfen.

**Acceptance Scenarios**:

1. **Given** ein Spiel in Arbeit, **When** der Trainer es öffnet, **Then** sieht er den Gesamtfortschritt, den Stand jedes Schritts und welche Abschnitte fertig sind.
2. **Given** ein fertiger Abschnitt, **When** er ihn antippt, **Then** öffnet sich die 3D-Ansicht an dieser Stelle. Nicht fertige Abschnitte sind dort als solche erkennbar.
3. **Given** eine offene Rückfrage, zum Beispiel zur Lage der Seitenlinie, **When** er sie beantwortet, **Then** läuft die Berechnung weiter, ohne fertige Teile neu zu rechnen.
4. **Given** eine offene Rückfrage, **When** der Trainer "Spiele" öffnet, **Then** ist das Spiel als "Rückfrage" gekennzeichnet, und die Navigation zeigt die Anzahl.
5. **Given** eine endgültig gescheiterte Berechnung, **When** er das Spiel öffnet, **Then** sieht er einen verständlichen Grund, und das Spiel zählt nicht gegen das Kontingent.
6. **Given** die gewünschte Benachrichtigung, **When** die ersten Abschnitte ansehbar sind, eine Rückfrage entsteht oder das Spiel fertig ist, **Then** bekommt er eine Mail mit Link.

---

### User Story 4 - Rückennummern den eigenen Spielern zuordnen (Priority: P2)

Matchspace liest Rückennummern aus dem Video. Der Trainer ordnet ihnen Namen aus dem Kader der Mannschaft zu. In der 3D-Ansicht stehen dann Namen über den Figuren.

**Why this priority**: Mit Namen wird die Ansicht persönlich. Sie funktioniert aber auch nur mit Nummern.

**Independent Test**: In einem fertigen Spiel eine Nummer zuordnen, ändern und entfernen und die Beschriftung in der Ansicht prüfen.

**Acceptance Scenarios**:

1. **Given** eine gelesene Nummer, die im Kader genau einmal vorkommt, **When** das Spiel fertig wird, **Then** ist der Name als Vorschlag eingetragen und bleibt änderbar.
2. **Given** eine im Video nicht lesbare Nummer, **When** das Spiel angesehen wird, **Then** bleibt sie leer und wird nicht aus Kader oder Aufstellung ergänzt.
3. **Given** eine geänderte Zuordnung, **When** sie gespeichert ist, **Then** gilt sie nur für dieses Spiel und ändert weder Bewegung noch Aussehen der Figur.
4. **Given** ein Spieler des Gegners, **When** die Ansicht ihn zeigt, **Then** trägt er höchstens seine Nummer, nie einen Namen.

---

### User Story 5 - Momente merken und weiterverwenden (Priority: P2)

Matchspace schlägt Momente wie Tore vor. Der Trainer springt sie an und merkt sich eigene Stellen mit einer kurzen Notiz in der Merkliste.

**Why this priority**: Für die Besprechung zählen einzelne Szenen, nicht 80 Minuten am Stück.

**Independent Test**: Einen Moment merken, umbenennen, aus der Merkliste öffnen und löschen.

**Acceptance Scenarios**:

1. **Given** ein geöffnetes Spiel, **When** der Trainer "Moment merken" wählt, **Then** liegt die Stelle mit Zeit und Bezeichnung in der Merkliste der Mannschaft.
2. **Given** ein gemerkter Moment, **When** jemand mit Zugriff auf die Mannschaft ihn öffnet, **Then** startet die 3D-Ansicht an dieser Stelle mit der gemerkten Kamera.
3. **Given** ein vorgeschlagener Moment, der nicht stimmt, **When** der Trainer ihn ausblendet, **Then** erscheint er für die Mannschaft nicht mehr.

---

### User Story 6 - Rechenaufträge betreiben (Priority: P2)

Der Betreiber sieht in der Plattformverwaltung alle Aufträge aller Vereine: was rechnet, was wartet, was hängt. Er kann einen Auftrag anhalten, vorziehen oder neu starten.

**Why this priority**: Der Betreiber haftet für den Dienst und muss Störungen vor den Kunden bemerken.

**Independent Test**: Aufträge in allen Zuständen anlegen und jede Aktion auslösen.

**Acceptance Scenarios**:

1. **Given** mehrere Aufträge, **When** der Betreiber die Seite öffnet, **Then** sieht er je Auftrag Verein, Spiel, Schritt, Fortschritt, Wartezeit und bisherige Rechenzeit.
2. **Given** ein Auftrag ohne Lebenszeichen, **When** die festgelegte Frist abläuft, **Then** gilt er als hängend und wird hervorgehoben.
3. **Given** ein gescheiterter Auftrag, **When** der Betreiber ihn neu startet, **Then** rechnet er ab dem letzten fertigen Schritt weiter.
4. **Given** die Auftragsliste, **When** der Betreiber sie nutzt, **Then** bekommt er dadurch keinen Zugriff auf Videos, 3D-Spiele oder Spielernamen.

---

### User Story 7 - Matchspace über den Tarif freischalten (Priority: P2)

Der Betreiber legt je Tarif fest, ob Matchspace enthalten ist und wie viele Spiele im Monat berechnet werden. Der Verein sieht seinen Verbrauch auf der vorhandenen Tarifseite.

**Why this priority**: Das ist die Grundlage für das Monatsabo und schützt den Betreiber vor unbegrenzten Rechenkosten.

**Independent Test**: Einem Tarif Matchspace mit zwei Spielen geben, zwei Spiele berechnen und den dritten Start versuchen.

**Acceptance Scenarios**:

1. **Given** ein Tarif ohne Matchspace, **When** ein Mitglied Vereinsfunk nutzt, **Then** erscheint Matchspace nicht in der Navigation, und direkte Aufrufe erklären, warum es nicht verfügbar ist.
2. **Given** ein Tarif mit Matchspace, **When** die Vereinsleitung die Tarifseite öffnet, **Then** sieht sie verbrauchte und enthaltene Spiele des Monats sowie den belegten Speicher.
3. **Given** ein Verein verliert Matchspace durch einen Tarifwechsel, **When** der Wechsel wirkt, **Then** sind seine Spiele nicht mehr abrufbar, bleiben aber für die Übergangsfrist erhalten und erscheinen bei erneuter Buchung wieder.

---

### User Story 8 - Einen Moment als Clip in einen Beitrag übernehmen (Priority: P3)

Wer Beiträge schreiben darf, erzeugt aus einem gemerkten Moment einen kurzen Videoclip und verwendet ihn in Social Media.

**Why this priority**: Das verbindet die Module und wirbt für den Verein, setzt aber alles andere voraus.

**Independent Test**: Aus einem Moment einen Clip erzeugen und ihn in einem Beitragsentwurf bis zur Freigabe bringen.

**Acceptance Scenarios**:

1. **Given** ein gemerkter Moment und das Recht, Beiträge zu erstellen, **When** die Person "Clip für Beitrag" wählt, **Then** entsteht ein Clip im Medienbestand, der alle vorhandenen Freigabe- und Einwilligungsprüfungen durchläuft.
2. **Given** ein Clip, **When** er erzeugt wird, **Then** enthält er keine Namen, solange die Person sie nicht ausdrücklich einschaltet.

---

### Edge Cases

- Beide Mannschaften tragen ähnliche Trikots: Die Berechnung stellt eine Rückfrage, statt Teams zu raten.
- Die Aufnahme beginnt nach dem Anpfiff, enthält nur eine Halbzeit oder hat eine Lücke: Vorhandenes wird berechnet, Fehlendes auf der Zeitleiste gekennzeichnet.
- Mehrere Kameras laufen zeitversetzt: Der Versatz wird erkannt; gelingt das nicht, folgt eine Rückfrage.
- Zwei Personen laden dasselbe Spiel hoch: Das System weist auf das vorhandene Spiel hin, bevor das Kontingent belastet wird.
- Ein Spiel wird während der Berechnung gelöscht: Die Berechnung endet, alle Daten verschwinden, und die Person erfährt vorher, ob das Kontingent zurückkommt.
- Ein abgebrochener Upload wird nicht fortgesetzt: Die Teildaten verschwinden nach sieben Tagen.
- Eine Person widerruft ihre Einwilligung: In allen Spielen verschwindet ihr Name, und ihre Figur wird neutral dargestellt.
- Eine Mannschaft oder ein Spieler wird archiviert: Bestehende Spiele bleiben ansehbar.
- Eine Rückfrage bleibt 14 Tage unbeantwortet: Der Auftrag ruht und belegt keine Rechenleistung, geht aber nicht verloren.

## Requirements *(mandatory)*

### Functional Requirements

**Modul und Rechte**

- **FR-001**: Matchspace MUSS ein Modul sein wie Social Media und PlayerBoard, freigeschaltet über den Tarif und abwählbar je Verein, Abteilung und Mannschaft.
- **FR-002**: Matchspace DARF KEINE eigene Registrierung, Anmeldung, Mitglieder- oder Tarifverwaltung einführen.
- **FR-003**: Das System MUSS die Rechte Ansehen, Bearbeiten (Hochladen, Rückfragen, Namen, Momente) und Löschen getrennt prüfen. Vereinsleitung, Abteilungsleitung und Trainer haben alle drei in ihrem Bereich; Spieler dürfen Spiele ihrer Mannschaft ansehen.
- **FR-004**: Jedes Spiel MUSS genau einer Mannschaft gehören. Videos, 3D-Daten, Namen und Momente DÜRFEN außerhalb der berechtigten Personen nicht abrufbar oder erkennbar sein.
- **FR-005**: 3D-Spiele DÜRFEN in dieser Ausbaustufe nicht öffentlich geteilt werden.

**Upload**

- **FR-006**: Nutzer MÜSSEN je Spiel eine oder mehrere Videodateien hochladen und jeder Datei Kamera und Spielabschnitt zuordnen können.
- **FR-007**: Einzelne Dateien bis 20 GB MÜSSEN möglich sein. Unterbrochene Uploads MÜSSEN fortsetzbar sein.
- **FR-008**: Vor dem Start MUSS die Person bestätigen, dass der Verein das Spiel filmen und verarbeiten darf und bei Minderjährigen die Einwilligungen vorliegen. Wer das wann bestätigt hat, MUSS nachvollziehbar bleiben.
- **FR-009**: Kontingent und Speicher MÜSSEN vor der Übertragung geprüft werden.

**Herkunft der Daten**

- **FR-010**: Gegner, Datum, Mannschaft und Spielernamen aus Vereinsfunk DÜRFEN nur als Beschriftung dienen. Sie DÜRFEN NICHT in die Berechnung von Bewegung, Aussehen, Nummern, Ball oder Momenten eingehen.
- **FR-011**: Was im Video nicht lesbar oder erkennbar ist, MUSS leer bleiben oder zu einer Rückfrage führen.
- **FR-012**: Die Trikotfarben beim Upload sind Angaben der Person zur Trennung der Teams und MÜSSEN als solche behandelt werden. Weichen sie vom Video ab, folgt eine Rückfrage.

**Berechnung**

- **FR-013**: Das System MUSS je Spiel Zustand, Schritte, Gesamtfortschritt und fertige Abschnitte von fünf Minuten anzeigen.
- **FR-014**: Fertige Abschnitte MÜSSEN vor dem Ende der Gesamtberechnung ansehbar sein.
- **FR-015**: Rückfragen MÜSSEN in der Oberfläche beantwortbar sein, ohne fertige Teile neu zu berechnen.
- **FR-016**: Ein Ausfall der Rechenleistung DARF keinen Auftrag verlieren und kein Spiel doppelt belasten.
- **FR-017**: Das Kontingent MUSS beim Start reserviert und bei endgültigem Scheitern zurückgegeben werden. Neustarts durch den Betreiber zählen nicht.
- **FR-018**: Aufträge verschiedener Vereine MÜSSEN fair abgearbeitet werden, sodass ein Verein mit vielen Spielen andere nicht aufhält.

**3D-Ansicht**

- **FR-019**: Die Ansicht MUSS Abspielen, Anhalten, Sprünge, mindestens vier Geschwindigkeiten, eine Zeitleiste mit Momenten und die fünf Kameras aus User Story 1 bieten.
- **FR-020**: Die Spielerauswahl MUSS über Auswahlfeld mit Vor und Zurück, Liste und Klick auf die Figur möglich sein und beide Mannschaften umfassen.
- **FR-021**: Namen und Ballspur MÜSSEN abschaltbar sein.
- **FR-022**: Die Ansicht MUSS am Telefon ohne waagerechtes Scrollen und mit Tastatur bedienbar sein und auf schwächeren Geräten ihre Darstellungsqualität senken.

**Namen, Momente und Datenschutz**

- **FR-023**: Berechtigte MÜSSEN Nummern der eigenen Mannschaft Personen aus dem Kader zuordnen können, je Spiel getrennt.
- **FR-024**: Personen des Gegners DÜRFEN nie namentlich geführt werden.
- **FR-025**: Bei Widerruf einer Einwilligung MÜSSEN Name und erkennbares Aussehen der Person aus allen Spielen verschwinden.
- **FR-026**: Beim Löschen eines Spiels MÜSSEN Videos, Zwischenergebnisse, 3D-Daten, Zuordnungen und Momente gelöscht werden. Vorher MUSS die Person bestätigen, was verloren geht.
- **FR-027**: Originalvideos MÜSSEN 30 Tage nach Fertigstellung automatisch gelöscht werden. Die 3D-Spiele bleiben, solange der Verein Matchspace gebucht hat, danach 90 Tage.
- **FR-028**: Berechtigte MÜSSEN Momente mit Zeit, Kamera und Bezeichnung merken, umbenennen, öffnen und löschen können. Sie gelten für die Mannschaft.

**Betrieb**

- **FR-029**: Der Betreiber MUSS alle Aufträge sehen, filtern, anhalten, vorziehen und neu starten können. Jede Aktion MUSS protokolliert werden.
- **FR-030**: Der Betreiber MUSS je Tarif die Zahl der Spiele im Monat festlegen können. Die Tarifseite MUSS den Verbrauch zeigen.
- **FR-031**: Der Betreiber MUSS die Rechenzeit je Spiel und Verein sehen, um Preise festlegen zu können.
- **FR-032**: Clips für Beiträge MÜSSEN dieselben Freigabe- und Einwilligungsprüfungen durchlaufen wie andere Medien.

### Key Entities

- **Spiel**: Eine Partie einer Mannschaft in Matchspace, mit Gegner, Datum, Trikotfarben, Zustand und optionalem Bezug zum Spielplan.
- **Aufnahme**: Eine Videodatei eines Spiels mit Kamera, Spielabschnitt und Löschdatum.
- **Rechenauftrag**: Die Berechnung eines Spiels mit Schritten, Fortschritt, Rechenzeit und Ergebnis.
- **Abschnitt**: Fünf Minuten des Spiels, die einzeln fertig und ansehbar werden.
- **Rückfrage**: Eine Frage der Berechnung an den Verein mit Bildstelle und Antwort.
- **Spur**: Eine im Video erkannte Person mit Team und, falls lesbar, Rückennummer.
- **Zuordnung**: Die Verbindung einer Nummer der eigenen Mannschaft mit einer Person aus dem Kader, je Spiel.
- **Moment**: Eine Stelle im Spiel, vorgeschlagen oder gemerkt.
- **Kontingent**: Enthaltene, reservierte und verbrauchte Spiele eines Vereins im Monat.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Eine Trainerin ohne Einführung startet Upload und Berechnung eines Spiels in unter drei Minuten Bedienzeit, reine Übertragungszeit nicht gerechnet.
- **SC-002**: Neun von zehn Testpersonen finden ohne Hilfe heraus, wie sie einen bestimmten Spieler verfolgen.
- **SC-003**: Ein fertiges Spiel ist auf einem üblichen Laptop und einem aktuellen Mittelklasse-Telefon nach höchstens fünf Sekunden abspielbar, bei 50 Mbit/s.
- **SC-004**: Die Ansicht läuft auf einem üblichen Laptop mit mindestens 30 Bildern je Sekunde bei 22 Spielern.
- **SC-005**: Ein Upload von 15 GB übersteht drei Verbindungsabbrüche und überträgt dabei höchstens fünf Prozent der Daten doppelt.
- **SC-006**: Erste Abschnitte sind innerhalb von 12 Stunden, das ganze Spiel innerhalb von 48 Stunden nach dem Upload ansehbar, sofern keine Rückfrage offen ist.
- **SC-007**: Kein Zugriffsversuch über Vereins- oder Mannschaftsgrenzen hinweg liefert Inhalte oder Hinweise auf deren Existenz.
- **SC-008**: Ein hängender Auftrag ist für den Betreiber nach höchstens 15 Minuten erkennbar.
- **SC-009**: Nach Löschung oder Widerruf sind die betroffenen Daten innerhalb von 24 Stunden nicht mehr abrufbar.

## Assumptions

- **Berechnung als Voraussetzung**: Heute berechnet Matchspace nur kurze Szenen von rund 25 Sekunden. Die Berechnung ganzer Spiele und ihr Betrieb als Dienst werden im Projekt Matchspace spezifiziert. Ohne sie lassen sich User Story 1 mit bereitgestellten Szenen und User Story 2 bauen, der Dienst aber nicht verkaufen.
- **Rechenleistung**: SC-006 ist ein Zielwert, keine Messung. Ob er erreichbar ist und was ein Spiel kostet, wird vor der Planung von User Story 3 gemessen.
- **Lizenzen**: Ein Teil der heutigen Figurenerzeugung (LHM++) ist nicht kommerziell nutzbar. Vor dem ersten zahlenden Kunden wird er lizenziert oder ersetzt.
- **Zahlung**: Einzug, Rechnungen und Mahnwesen sind nicht Teil dieser Spezifikation. Der Betreiber weist Tarife bis dahin von Hand zu.
- **Recht**: Bewegungsdaten und Aussehen Minderjähriger, auch des Gegners, brauchen vor dem Verkauf eine Datenschutz-Folgenabschätzung. Die Bestätigung aus FR-008 ersetzt sie nicht.
- **Mitglieder und Rollen**: Die vorhandenen Rollen reichen aus; es entsteht keine neue Rolle.
- **Spielplan und Kader**: Beide sind in Vereinsfunk vorhanden. Fehlen sie, funktioniert Matchspace mit eigenen Eingaben und Nummern.
- **Sprache**: Die Oberfläche ist deutsch wie der Rest von Vereinsfunk.
- **Fristen und Mengen**: 20 GB, 30 Tage, 90 Tage, 14 Tage und 7 Tage sind Startwerte, die der Betreiber bestätigt.
- **Nicht enthalten**: Live-Berechnung während des Spiels, öffentliche Links, der Vergleich mit Veo-Werten und andere Sportarten.
