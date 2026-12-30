# Feature Specification: Personen nur an einer Stelle

**Feature Branch**: `010-central-persons`

**Created**: 2026-12-31

**Status**: Draft

**Input**: Betreiber: "Es sollte nur einen Ort geben, an dem Mitglieder, Spieler und Trainer hinzugefügt werden können, und das ist auf Vereinsebene. Dort muss alles zu den Mitgliedern gehandelt werden und erst dann können diese Spieler in den Modulen referenziert werden. Dass wir in PlayerBoard eigene Spieler anlegen, gefällt mir nicht." Anlegen dürfen Vereins- und Abteilungsadmins sowie Trainer für ihre eigene Mannschaft.

Begriffe: **Person** ist ein Eintrag im Verzeichnis des Vereins. **Zuordnung** verbindet eine Person mit einer Abteilung oder Mannschaft. **Kader** ist die Auswahl eines Moduls aus den Personen einer Mannschaft.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Eine Person in mehreren Mannschaften führen (Priority: P1)

Unter "Mitglieder" ordnet eine berechtigte Person jemandem eine oder mehrere Mannschaften zu.

**Why this priority**: Ohne mehrere Zuordnungen lässt sich das Anlegen in PlayerBoard nicht entfernen, ohne dass Kader verloren gehen.

**Independent Test**: Eine Person zwei Mannschaften zuordnen und prüfen, dass sie in beiden Listen steht.

**Acceptance Scenarios**:

1. **Given** eine Person in Mannschaft A, **When** sie zusätzlich Mannschaft B zugeordnet wird, **Then** steht sie in beiden Listen und bleibt eine einzige Person mit einem Profil.
2. **Given** eine Person in zwei Mannschaften, **When** eine Zuordnung entfernt wird, **Then** bleibt die andere bestehen.
3. **Given** ein Trainer von Mannschaft B, **When** er die Person öffnet, **Then** sieht er sie wie jede Person seiner Mannschaft, erfährt aber nichts über Mannschaften, die er nicht sehen darf, außer dass die Person dort nicht allein ihm zugeordnet ist.
4. **Given** der heutige Bestand, **When** umgestellt wird, **Then** hat jede Person mindestens ihre bisherige Zuordnung und zusätzlich jede Mannschaft, in deren Kader sie steht.

---

### User Story 2 - PlayerBoard wählt nur noch aus (Priority: P1)

Ein Trainer stellt den Kader aus den Personen seiner Mannschaft zusammen. Fehlt jemand, führt ein Verweis zu "Person hinzufügen" und zurück.

**Why this priority**: Das ist die eigentliche Forderung.

**Independent Test**: Kaderseite öffnen: kein Formular für neue Personen; eine zentral angelegte Person lässt sich aufnehmen.

**Acceptance Scenarios**:

1. **Given** die Kaderseite, **When** ein Trainer Spieler hinzufügen will, **Then** wählt er eine oder mehrere Personen seiner Mannschaft aus und kann keine neue anlegen.
2. **Given** eine fehlende Person, **When** der Trainer "Person hinzufügen" wählt, **Then** legt er sie zentral mit seiner Mannschaft vorausgewählt an und kehrt zum Kader zurück.
3. **Given** ein Spieler im Kader, **When** der Trainer ihn bearbeitet, **Then** ändert er dort nur Rückennummer, Position und aktiv; Name, Geburtsjahr und E-Mail ändert er auf der Seite der Person.
4. **Given** bestehende Kader, Punkte und Auswertungen, **When** umgestellt wird, **Then** bleiben sie unverändert.

---

### User Story 3 - Ein Trainer pflegt seine Personen an der zentralen Stelle (Priority: P2)

Ein Trainer legt Personen für seine Mannschaft an und ändert deren Angaben.

**Why this priority**: Neue Kinder im Training dürfen nicht auf die Vereinsleitung warten.

**Independent Test**: Als Trainer anlegen und ändern; für eine fremde Mannschaft ablehnen lassen.

**Acceptance Scenarios**:

1. **Given** ein Trainer, **When** er eine Person anlegt, **Then** ist sie einer seiner Mannschaften zugeordnet.
2. **Given** ein Trainer, **When** er eine Person ohne Mannschaft oder für eine fremde Mannschaft anlegen oder zuordnen will, **Then** wird das abgelehnt.
3. **Given** eine gleichnamige Person mit gleichem Geburtsjahr irgendwo im Verein, **When** jemand sie erneut anlegen will, **Then** erscheint ein Hinweis, dass es sie schon gibt und wer sie zuordnen kann, ohne weitere Angaben zu ihr.

### Edge Cases

- Die letzte Mannschaftszuordnung wird entfernt: Die Person bleibt im Verein; wer nur über diese Mannschaft Zugriff hatte, sieht sie nicht mehr.
- Eine Person wird aus einer Mannschaft entfernt, in deren Kader sie steht: Vorher steht da, was passiert; der Kadereintrag wird inaktiv, Punkte bleiben.
- Eine Mannschaft wird gelöscht: Ihre Personen bleiben der Abteilung zugeordnet.
- Ein Abgleich mit einer Datenquelle nennt eine andere Mannschaft als bisher: Er ersetzt die Zuordnung, die er selbst gesetzt hat; von Hand gesetzte Zuordnungen bleiben.
- Eine Einwilligung gilt nur für bestimmte Abteilungen: Sie gilt weiter nur dort, auch wenn die Person in mehreren steht.
- Die Person ist ausgetreten: Alle Zuordnungen bleiben für den Verlauf, neue Kaderaufnahmen sind nicht möglich.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Personen DÜRFEN nur über "Mitglieder" und den Abgleich mit Datenquellen entstehen. Kein Modul DARF Personen anlegen.
- **FR-002**: Eine Person MUSS mehreren Abteilungen und Mannschaften zugeordnet sein können.
- **FR-003**: Vereins- und Abteilungsleitung DÜRFEN in ihrem Bereich anlegen und zuordnen, Trainer nur für ihre Mannschaften.
- **FR-004**: Wer eine Person heute über ihre Mannschaft sehen oder ändern darf, MUSS das über jede ihrer Zuordnungen dürfen. Niemand DARF durch die Umstellung Personen sehen, die er vorher weder im Verzeichnis noch in einem Kader sah.
- **FR-005**: Alle Stellen, die nach der Mannschaft einer Person fragen (Listen, Zählungen, Einwilligung, Freigaben, Module), MÜSSEN alle Zuordnungen berücksichtigen.
- **FR-006**: Module DÜRFEN nur Personen referenzieren, die der Mannschaft zugeordnet sind.
- **FR-007**: Moduleigene Angaben (Rückennummer, Position, aktiv) MÜSSEN im Modul bleiben; Personendaten MÜSSEN allein auf der Seite der Person geändert werden.
- **FR-008**: Änderungen an Zuordnungen MÜSSEN auditiert werden.
- **FR-009**: Die Umstellung DARF keine Kadereinträge, Punkte, Fotos oder Auswertungen verlieren.
- **FR-010**: Kein Zugriff und keine Zuordnung DARF Vereine verbinden.

### Key Entities

- **Person**: wie heute, ohne Beschränkung auf eine Mannschaft.
- **Zuordnung**: Person mit Abteilung und optional Mannschaft.
- **Kadereintrag**: Verweis eines Moduls auf eine Person mit moduleigenen Angaben.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Es gibt genau eine Oberfläche, auf der eine Person entsteht.
- **SC-002**: Ein Trainer legt eine neue Person an und nimmt sie in den Kader auf in unter einer Minute.
- **SC-003**: Nach der Umstellung sind 100 % der Kadereinträge und Punktestände unverändert.
- **SC-004**: Kein Testfall zeigt jemandem eine Person außerhalb seiner Bereiche.

## Assumptions

- Die Rechte aus specs/008 bleiben; Anlegen hängt weiter am Recht, das Verzeichnis zu sehen.
- "Mitglieder" bleibt die Oberfläche; "Verzeichnis" und Profilseite bekommen die mehreren Zuordnungen mit.
- Aufgaben (Trainer, Betreuer) und Konten bleiben, wie sie sind.
- Spielerkonten und Einladungen sind ein eigenes Vorhaben (Plan 065, Paket 3).
- Wird vor dem Editor des Card Creators (specs/009) umgesetzt.
