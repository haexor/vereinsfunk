# Feature Specification: Fehlerbehebungen aus dem Gesamtreview

**Feature Branch**: `fix/full-review`

**Created**: 2026-12-25

**Status**: Draft

**Input**: "Komplettes Review zu vereinsfunk; valide Bugs finden und fixen." Geprüfter Stand: Commit `05b7b2f544a844028b066a7f4f72b7be1244628a`.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Nur Freigegebenes wird veröffentlicht (Priority: P1)

Freigebende können sich darauf verlassen, dass genau die Fassung erscheint, die sie geprüft haben.

**Why this priority**: Ein nicht geprüfter Beitrag, auch einer mit Minderjährigen, konnte öffentlich werden.

**Independent Test**: Freigabe einholen, danach Fassung oder Spieltermin ändern und die Veröffentlichung auslösen.

**Acceptance Scenarios**:

1. **Given** eine neuere Fassung liegt zur Freigabe vor, **When** die Freigabe der alten Fassung neu aufgelöst oder entschieden wird, **Then** wird das abgewiesen und der Beitrag bleibt ungeprüft.
2. **Given** ein eingeplanter Beitrag, **When** seine Freigabe durch eine Termin- oder Medienänderung ungültig wird, **Then** wird er nicht veröffentlicht, die Einplanung wird storniert.
3. **Given** zwei Freigebende entscheiden gleichzeitig, **When** eine Person ablehnt, **Then** hebt die spätere Zustimmung die Ablehnung nicht auf.
4. **Given** ein Beitrag wird eingeplant und veröffentlicht, **When** Kalender und Auswertung geöffnet werden, **Then** zeigen sie Termin und Status.
5. **Given** eine Abteilungsleitung mit Veröffentlichungsrecht, **When** sie einen eigenen eingeplanten Beitrag ausführt, **Then** findet das System ihn.
6. **Given** ein getrennter oder abgelaufener Kanal, **When** er erneut verbunden wird, **Then** funktioniert er wieder.

---

### User Story 2 - Personen- und Vereinsdaten bleiben geschützt (Priority: P1)

**Why this priority**: Betroffen sind Einwilligungsnachweise, Fotos Minderjähriger und das interne Netz des Betreibers.

**Independent Test**: Jeder Zugriffsweg wird als Person ohne Berechtigung ausprobiert.

**Acceptance Scenarios**:

1. **Given** eine Vereinshomepage leitet auf eine interne Adresse um, **When** sie analysiert wird, **Then** wird die interne Adresse nicht aufgerufen.
2. **Given** ein Nachweis wird von einer noch gültigen Einwilligung mitbenutzt, **When** die Aufbewahrung läuft, **Then** bleibt er erhalten.
3. **Given** eine Abteilungsleitung, **When** sie ihre Abteilung einem anderen Verein zuordnen will, **Then** wird das abgewiesen.
4. **Given** ein Mitglied ohne Bezug zur Abteilung, **When** es noch nicht freigegebene Fotos abrufen will, **Then** erhält es keine.
5. **Given** eine auf einem Foto erfasste Person hat den Kader verlassen, **When** das Foto erneut geprüft wird, **Then** wird ihre Einwilligung weiterhin verlangt.
6. **Given** eine als minderjährig geführte Person ohne Geburtsjahr, **When** ein anderes Feld geändert wird, **Then** bleibt sie als minderjährig geführt.

---

### User Story 3 - Datenübernahme verfälscht keine Bestände (Priority: P2)

**Why this priority**: Ein Tippfehler in einer Datei konnte Mitglieder als ausgetreten markieren.

**Independent Test**: Dateien mit fehlerhaften Zeilen einlesen und Bestand vergleichen.

**Acceptance Scenarios**:

1. **Given** eine bekannte Person steht mit fehlerhafter Zeile in der Quelle, **When** abgeglichen wird, **Then** gibt es einen Konflikt und keinen Austritt.
2. **Given** eine einzelne ungültige Spiel- oder Terminzeile, **When** abgeglichen wird, **Then** werden alle übrigen Zeilen übernommen und die ungültige gemeldet.
3. **Given** eine von einem deutschen Tabellenprogramm gespeicherte Datei, **When** sie eingelesen wird, **Then** bleiben Umlaute erhalten.
4. **Given** eine abteilungsgebundene Quelle mit Mannschaftsspalte, **When** sie eingelesen wird, **Then** werden Mannschaften dieser Abteilung erkannt, archivierte nicht.

---

### User Story 4 - Vorgänge bleiben nicht hängen (Priority: P2)

**Why this priority**: Betroffene kamen ohne Eingriff in die Datenbank nicht weiter.

**Independent Test**: Jeder Vorgang wird im auslösenden Zustand wiederholt und muss gelingen oder eine verständliche Absage liefern.

**Acceptance Scenarios**:

1. **Given** ein Beitrag aus der Textwerkstatt, **When** er gelöscht wird, **Then** gelingt das.
2. **Given** eine Person nur mit Abteilungs- oder Mannschaftsrolle, **When** sie eine ihr erlaubte Aktion ausführt, **Then** gelingt sie.
3. **Given** zwei Abteilungen erzeugen Texte aus denselben Angaben, **When** beide warten, **Then** erhält jede ihr eigenes Ergebnis.
4. **Given** ein Hintergrundlauf ist abgebrochen, **When** Zeit vergangen ist, **Then** kann er neu gestartet werden.
5. **Given** ein erwartbarer Konflikt (Tarifgrenze, doppelte Rolle, vergebener Name), **When** er eintritt, **Then** kommt eine Absage statt eines internen Fehlers.

---

### User Story 5 - Die Oberfläche arbeitet mit dem gewählten Bereich (Priority: P3)

**Why this priority**: Falsche Bereichsdaten führten zu überschriebenen Einstellungen und verlorener Arbeit.

**Independent Test**: Bereich wechseln, während Antworten ausstehen, und Inhalte prüfen.

**Acceptance Scenarios**:

1. **Given** ein Wechsel von Verein oder Mannschaft, **When** die neue Ansicht erscheint, **Then** stammen Filter, Auswahl und Einstellungen nicht aus der vorherigen.
2. **Given** ein lokaler Entwurf, **When** die Werkstatt ohne Änderung verlassen wird, **Then** entsteht kein weiterer Entwurf.
3. **Given** eine unbekannte E-Mail-Adresse, **When** ein Anmeldelink angefordert wird, **Then** ist die Antwort dieselbe wie bei einer bekannten.

---

### User Story 6 - Betrieb und Entwicklungsumgebung starten verlässlich (Priority: P3)

**Why this priority**: Betrifft nur Betreiber und Entwickelnde.

**Independent Test**: Umgebung mit dokumentierten Befehlen starten; zwei Auslieferungen kurz nacheinander.

**Acceptance Scenarios**:

1. **Given** die dokumentierte lokale Umgebung, **When** sie gestartet wird, **Then** läuft der Hintergrunddienst.
2. **Given** zwei überlappende Auslieferungen, **When** beide enden, **Then** ist die neuere aktiv.

### Edge Cases

- Eine Freigabe wird für die aktuelle Fassung ungültig: Neuauflösung bleibt möglich.
- Eine Veröffentlichung läuft bereits, während ein neuer Kandidat angenommen wird: die Annahme wird abgewiesen.
- Der Nachfolger einer Einwilligung ist widerrufen: der gemeinsame Nachweis wird nach Fristablauf gelöscht.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Das System MUSS Neuauflösung, Entscheidung und Ausführung auf die aktuelle Fassung mit gültiger Freigabe beschränken.
- **FR-002**: Das System MUSS Termin und Veröffentlichungsstatus am Beitrag führen.
- **FR-003**: Das System MUSS jeden Verbindungsaufbau der Homepage-Analyse gegen interne Ziele prüfen, auch nach Umleitungen.
- **FR-004**: Das System MUSS Nachweise erhalten, solange eine gültige Einwilligung sie benutzt.
- **FR-005**: Das System MUSS Mandanten- und Abteilungsgrenzen auch bei direktem Datenzugriff durchsetzen.
- **FR-006**: Der Abgleich MUSS fehlerhafte Zeilen einzeln melden und darf vorhandene Datensätze dadurch nicht stilllegen.
- **FR-007**: Rollen auf Abteilungs- und Mannschaftsebene MÜSSEN die ihnen erlaubten Aktionen ausführen können.
- **FR-008**: Abgebrochene Hintergrundläufe MÜSSEN erneut startbar sein.
- **FR-009**: Die Oberfläche DARF verspätete Antworten eines verlassenen Bereichs nicht anzeigen oder speichern.
- **FR-010**: Jede Korrektur MUSS durch einen automatisierten Test belegt sein, der ohne sie fehlschlägt, soweit das Verhalten automatisiert prüfbar ist.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Kein Testweg führt zur Veröffentlichung einer nicht freigegebenen Fassung.
- **SC-002**: Kein Zugriffstest liefert Daten eines fremden Vereins oder einer unberechtigten Abteilung.
- **SC-003**: Eine Datei mit einer fehlerhaften Zeile übernimmt 100 % der gültigen Zeilen und legt 0 vorhandene Datensätze wegen des Fehlers still.
- **SC-004**: Alle vor der Änderung bestehenden Tests bleiben grün.

## Assumptions

- Sichtbare Änderungen der Oberfläche sind nicht enthalten: Sie setzen `DESIGN.md` voraus, die Entscheidungen des Betreibers braucht. Betroffen sind die Ausblendung der Fotoliste bei aktiver Bildkomposition, der Dashboard-Schritt zur Ansprechperson, inaktive Spieler in der Veo-Spielkarte und der Hinweis nach Logo-Bereinigung.
- Ob Mannschaftsrollen Beiträge zur Freigabe einreichen dürfen, ist eine offene Produktentscheidung und nicht enthalten.
- Bereits falsch gespeicherte Daten werden nur berichtigt, wo der richtige Wert eindeutig ableitbar ist.
