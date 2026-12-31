# Feature Specification: Vereinsfunk als installierbare App

**Feature Branch**: `011-app-shell`

**Created**: 2026-12-31

**Status**: Draft

**Input**: Betreiber: "Die Leute wollen eine App installieren, die ihre Zugangsdaten dauerhaft speichert und die man einfach auf dem Desktop anklicken kann." Paket 1 aus [plans/064](../../plans/064-trainingsmodul-und-native-app.md): App für Linux, Windows, macOS, Android und iPhone mit derselben Oberfläche wie im Browser, Anmeldung per Code, dauerhaft und sicher gespeicherte Anmeldung, Installationspakete, Updates und Kontolöschung.

Begriffe: **App** ist die installierte Anwendung. **Browser-Version** ist die bisherige Web-Anwendung. **Konto** ist der Zugang einer Person zur Anmeldung. **Person** ist der Eintrag im Verzeichnis eines Vereins.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Installieren, anmelden, angemeldet bleiben (Priority: P1)

Jemand aus dem Verein installiert die App auf dem Rechner oder Telefon, meldet sich einmal mit dem Code aus der E-Mail an und bleibt angemeldet.

**Why this priority**: Das ist der Grund für die App.

**Independent Test**: App installieren, mit Code anmelden, Gerät neu starten, App öffnen: Die Person ist angemeldet.

**Acceptance Scenarios**:

1. **Given** eine frisch installierte App, **When** die Person ihre E-Mail-Adresse eingibt und danach den Code aus der Mail, **Then** ist sie angemeldet, ohne die App zu verlassen.
2. **Given** eine angemeldete Person, **When** sie die App beendet oder das Gerät neu startet, **Then** ist sie beim nächsten Öffnen angemeldet.
3. **Given** eine gewählte Gruppe mit Vereinsfarben, **When** die App neu startet, **Then** sind Gruppe und Farben wieder da.
4. **Given** ein falscher oder abgelaufener Code, **When** er eingegeben wird, **Then** erklärt die App das und bietet einen neuen Code an.
5. **Given** eine angemeldete Person, **When** sie sich abmeldet, **Then** sind Anmeldung und lokal gespeicherte Vereinsdaten gelöscht.
6. **Given** ein entzogener Zugriff, **When** die App wieder online ist, **Then** verlangt sie eine neue Anmeldung oder zeigt die entzogenen Bereiche nicht mehr.

---

### User Story 2 - Den heutigen Funktionsstand in der App nutzen (Priority: P1)

Was eine Person im Browser darf und kann, kann sie auch in der App.

**Why this priority**: Eine App, in der Teile fehlen, zwingt zurück in den Browser.

**Independent Test**: Alle Menüpunkte mit einem Konto mit allen Rechten in App und Browser durchgehen, je Plattform.

**Acceptance Scenarios**:

1. **Given** dieselbe Person, **When** sie App und Browser vergleicht, **Then** sieht sie dieselben Bereiche und Daten.
2. **Given** eine Seite mit Foto, **When** die Person ein Bild vom Gerät wählt oder aufnimmt, **Then** kommt es an wie im Browser.
3. **Given** eine Funktion, die eine Datei liefert, **When** die Person sie speichert, **Then** kann sie die Datei auf dem Gerät wiederfinden.
4. **Given** ein Verweis auf eine externe Seite, etwa die Verbindung eines Social-Media-Kontos oder eine öffentliche Mannschaftsseite, **When** er angetippt wird, **Then** öffnet er sich so, dass die Person danach ohne neue Anmeldung in der App weiterarbeiten kann.
5. **Given** kein Netz, **When** die App startet, **Then** sagt sie, dass keine Verbindung besteht, und zeigt keine leere oder kaputte Seite.

---

### User Story 3 - Aktuell bleiben (Priority: P2)

Die Person bekommt neue Versionen, ohne sich darum kümmern zu müssen, und eine ältere Version funktioniert bis dahin weiter.

**Why this priority**: Die Browser-Version ändert sich laufend. Ohne Updates veralten installierte Apps.

**Independent Test**: Eine ältere Version installieren, eine neuere veröffentlichen, App öffnen.

**Acceptance Scenarios**:

1. **Given** eine neuere Version, **When** die Desktop-App startet, **Then** bietet sie das Update an und behält danach die Anmeldung.
2. **Given** eine ältere Version, die der Dienst noch unterstützt, **When** sie benutzt wird, **Then** funktioniert sie.
3. **Given** eine Version, die der Dienst nicht mehr unterstützt, **When** sie startet, **Then** sagt sie das und nennt den Weg zum Update.

---

### User Story 4 - Das eigene Konto löschen (Priority: P2)

Eine Person löscht ihr Konto selbst, in der App und im Browser.

**Why this priority**: Die App-Stores verlangen das, und ohne es gibt es keine Veröffentlichung in Play Store und App Store.

**Independent Test**: Mit einem Testkonto löschen, danach die Anmeldung versuchen und den Verein als Admin ansehen.

**Acceptance Scenarios**:

1. **Given** eine angemeldete Person, **When** sie die Löschung wählt und bestätigt, **Then** ist ihr Konto gelöscht und sie ist auf allen Geräten abgemeldet.
2. **Given** ein gelöschtes Konto, **When** der Verein die Person ansieht, **Then** bleibt der Eintrag im Verzeichnis ohne Konto erhalten und veröffentlichte Inhalte bleiben bestehen.
3. **Given** die einzige Vereinsadministratorin eines Vereins, **When** sie löschen will, **Then** wird sie aufgefordert, die Verwaltung zuerst zu übergeben.

---

### Edge Cases

- Die Mail mit dem Code kommt auf einem anderen Gerät an: Der Code lässt sich abtippen.
- Das Gerät hat keinen sicheren Speicher (Linux ohne Schlüsselbund): Die App sagt, dass die Anmeldung dort nicht sicher gespeichert werden kann. Sie legt den Zugang nicht unbemerkt ungeschützt ab und verlangt nach einem Neustart eine neue Anmeldung.
- Ein Einladungslink aus einer Mail öffnet den Browser: Die Einladung lässt sich dort annehmen, danach funktioniert die Anmeldung in der App.
- Mehrere Personen teilen sich ein Gerät: Nach dem Abmelden sieht die nächste Person nichts von der vorherigen.
- Die Kontolöschung wird unterbrochen: Ein erneuter Versuch führt sie zu Ende.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Es MUSS eine installierbare App zuerst für Windows, Linux und Android geben. macOS und iPhone folgen als zweite Auslieferung; FR-004 bis FR-009 gelten dann auch dort.
- **FR-002**: App und Browser-Version MÜSSEN dieselbe Oberfläche und denselben Funktionsumfang haben; die Browser-Version darf sich durch die App nicht verschlechtern.
- **FR-003**: Die Anmeldung MUSS in der App mit einem Code aus der E-Mail möglich sein. Die Mail MUSS weiterhin auch den Link für die Browser-Version enthalten.
- **FR-004**: Die Anmeldung MUSS in einem vom Betriebssystem geschützten Speicher liegen und Neustarts überdauern.
- **FR-005**: Fehlt ein geschützter Speicher, MUSS die App das sagen und DARF den Zugang nicht ungeschützt dauerhaft speichern.
- **FR-006**: Gewählte Gruppe und Vereinsfarben MÜSSEN Neustarts überdauern.
- **FR-007**: Abmelden MUSS die Anmeldung und alle lokal gespeicherten Vereinsdaten löschen.
- **FR-008**: Ohne Netz MUSS die App starten und den Zustand verständlich anzeigen.
- **FR-009**: Dateiauswahl, Kamera, Speichern von Dateien und externe Verweise MÜSSEN auf jeder Plattform funktionieren.
- **FR-010**: Die Desktop-Apps (Windows, Linux, später macOS) MÜSSEN Updates selbst anbieten.
- **FR-011**: Der Dienst MUSS ältere unterstützte App-Versionen weiter bedienen; eine nicht mehr unterstützte Version MUSS darauf hinweisen.
- **FR-012**: Android-Nutzer MÜSSEN die App und ihre Updates über den Play Store erhalten.
- **FR-013**: In der zweiten Auslieferung MÜSSEN iPhone-Nutzer die App über TestFlight und später den App Store erhalten.
- **FR-014**: Das Windows-Installationsprogramm wird zunächst ohne Signaturzertifikat ausgeliefert; die Downloadseite MUSS die Warnung von Windows erklären.
- **FR-015**: Jede Person MUSS ihr Konto in App und Browser selbst löschen können, mit ausdrücklicher Bestätigung.
- **FR-016**: Die Löschung MUSS das Konto und die persönlichen Angaben, die nur zum Konto gehören, entfernen. Einträge, die der Verein führt, bleiben ohne Verbindung zum Konto erhalten.
- **FR-017**: Der letzte Vereinsadministrator eines Vereins DARF sein Konto erst löschen, wenn die Verwaltung übergeben ist.
- **FR-018**: Jede Kontolöschung MUSS protokolliert werden, ohne die gelöschten Angaben zu wiederholen.
- **FR-019**: Für die Prüfung durch einen Store MUSS es einen Demo-Verein ohne echte Daten geben, dessen Zugang ohne fremdes Postfach funktioniert, ohne den Schutz anderer Konten zu schwächen.
- **FR-020**: Die App DARF keine Buchung oder Bezahlung von Modulen anbieten.

### Key Entities

- **App-Version**: ausgelieferter Stand je Plattform; unterstützt oder nicht mehr unterstützt.
- **Gerätedaten**: auf dem Gerät gespeicherte Anmeldung, gewählte Gruppe und Vereinsfarben.
- **Kontolöschung**: Zeitpunkt und Kennung des gelöschten Kontos für das Protokoll.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Von der installierten App bis zur ersten angemeldeten Seite vergehen höchstens 2 Minuten.
- **SC-002**: Nach 20 Neustarts innerhalb von 30 Tagen ist auf jeder Plattform keine neue Anmeldung nötig.
- **SC-003**: Auf jeder Plattform lässt sich jeder Menüpunkt öffnen und mindestens eine Schreibaktion je Modul ausführen.
- **SC-004**: Eine angemeldete App zeigt nach dem Start auf einem durchschnittlichen Telefon innerhalb von 3 Sekunden die erste Seite.
- **SC-005**: Eine Person kann ihr Konto in unter 1 Minute löschen, ohne den Verein oder den Betreiber anzuschreiben.
- **SC-006**: Nach Abmelden oder Löschen sind auf dem Gerät keine Vereinsdaten mehr lesbar.

## Assumptions

- Offline-Lesen von Trainings ist Paket 3 und nicht Teil dieser Spezifikation.
- Bearbeiten ohne Netz, Push-Nachrichten und biometrische Sperre sind nicht Teil dieser Spezifikation.
- Die Linux-App wird als AppImage ausgeliefert, Windows als Installationsprogramm.
- Die Browser-Version behält die Anmeldung per Link; der Code funktioniert dort zusätzlich.
- Veröffentlichte Beiträge und Freigaben bleiben nach einer Kontolöschung unverändert nachvollziehbar.
- Konten von Kindern, die Trainer oder Admins mit Erlaubnis der Eltern angelegt haben, werden genauso gelöscht wie andere; Eltern wenden sich dafür an den Verein oder nutzen den Zugang des Kindes.
- Der Versuch unter Linux (Branch `spike/tauri-shell`) hat gezeigt: Die Oberfläche läuft ohne Server, die Anmeldung überdauert Neustarts, der Schlüsselbund ist nutzbar; Cookies überdauern dort nicht. macOS, iPhone, Windows und Android sind nicht geprüft. Matchspace-Viewer und Bildbearbeitung sind in keiner App geprüft.
- Zum Testen auf Mac und iPhone steht ein Kollege zur Verfügung. Das Apple-Entwicklerkonto (99 US-Dollar im Jahr) wird erst für die zweite Auslieferung gebraucht.
- Für den Play Store wird ein Google-Entwicklerkonto gebraucht (einmalig 25 US-Dollar). Der Store verlangt auch einen Weg, die Kontolöschung ohne installierte App anzustoßen; das leistet die Browser-Version.
