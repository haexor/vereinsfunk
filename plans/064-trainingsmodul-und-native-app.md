# Plan 064: Trainingsmodul und native App

Stand: 2026-12-30. Entwurf, noch nicht in Arbeitspakete mit Spezifikationen zerlegt.

## Ziel

Die lokale Trainer-Anwendung „Feldwerk“ (Repository „Fußballmanagement“, Stand `48f5126`) geht fachlich in Vereinsfunk auf. Trainer planen Trainings und haben sie auf dem Platz auch ohne Netz dabei. Vereinsfunk gibt es zusätzlich zur Web-App als installierbare App.

## Entscheidungen

- **Fachlich übernehmen, neu bauen.** Konzept und Fachregeln (Altersklassen, Spielformen, Saisonübernahme, Spielerprofil) werden übernommen. Electron-, SQLite- und React-Code nicht. Feldwerk wird nicht weiterentwickelt.
- **Eine Oberfläche.** Ein Frontend (`apps/web`) in zwei Builds: mit Server-Rendering im Browser, ohne Server-Rendering in der Tauri-App. Kein zweites Frontend.
- **Plattformen:** Windows, Linux, Android und iOS als Tauri-App, dazu der Browser. Offline-Lesen gibt es in den Apps, nicht im Browser.
- **Keine haex-vault-Erweiterung.** Vereine sollen eine App installieren und starten, Supabase bleibt die Quelle. Build-, Signier- und CI-Erfahrung aus haex-vault wird wiederverwendet.
- **Offline:** Lesen ist Pflicht, Bearbeiten folgt später.

## Wohin die Feldwerk-Teile gehören

| Feldwerk | Vereinsfunk |
|---|---|
| Verein, Wappen, Farben, Mannschaften | vorhanden |
| Kalender | vorhanden, Trainings anbinden |
| Saisons mit Archiv | neu, in der Basis |
| Spielerprofil (Fuß, Nebenpositionen, Entwicklung, Spielberechtigung) | Kader und PlayerBoard erweitern |
| Philosophie, Prinzipien, Taktiktafel, Übungen, Trainings- und Saisonplanung, Export | neues Modul „Training“ |
| Card-Creator | bleibt eigenständig, Anbindung später |

## App

- **Anmeldung:** Code aus der E-Mail statt Link. Dafür zeigen die Mail-Vorlagen zusätzlich den Code.
- **Angemeldet bleiben:** Der Anmeldetoken liegt im Schlüsselspeicher des Betriebssystems und wird erneuert. Neu anmelden muss man sich nach Abmelden oder entzogenem Zugriff.
- **Verteilung:** Windows-Installer, Linux-AppImage, Android-Paket, iOS über TestFlight und App Store.
- **Updates:** Windows und Linux aktualisieren sich selbst. Android kann das mit dem Tauri-Updater nicht; dort braucht es den Play Store oder eine neue APK von Hand. iOS aktualisiert über den App Store.
- **iOS-Voraussetzungen:** Apple-Developer-Konto (99 US-Dollar im Jahr) und ein Build auf macOS, lokal oder über einen macOS-Runner in der CI. Die App muss durch Apples Prüfung. Modul-Abos werden in der App nicht zum Kauf angeboten, sonst verlangt Apple in der Regel sein eigenes Bezahlsystem. Vor der Einreichung gegen die dann gültigen Richtlinien prüfen.
- **Stores:** Wer ein Konto anlegen kann, muss es auch löschen können. Eine Konto-Löschung gibt es heute nicht. Die Prüfer brauchen außerdem einen Demo-Verein ohne echte Daten und einen Zugang, der ohne fremdes Postfach funktioniert.
- **API:** Die Herkunft der App muss zusätzlich zur Web-Adresse per CORS erlaubt werden. Die API muss ältere installierte Versionen weiter bedienen.

## Offline

- Herunterladen pro Einheit oder „alle kommenden“. Online geöffnet aktualisiert die App geladene und neue Einheiten der eigenen Mannschaften.
- Lokal liegen Ablauf, Übungen, Coachingpunkte, Grafiken, Animationsdaten und die Namen für die Gruppeneinteilung. Keine Entwicklungsnotizen. Videos nur auf Wunsch.
- Die Ansicht „Meine Trainings“ startet ohne Netz und mit abgelaufener Anmeldung und zeigt den Stand der Daten.
- Abmelden löscht alle lokalen Daten. Ein entzogener Zugriff wirkt erst, wenn das Gerät wieder online ist.
- Bearbeiten später: zuerst Notizen und Nachbereitung, dann ganze Einheiten. Jede Einheit trägt von Anfang an eine Versionsnummer. Bei Konflikten bleiben beide Fassungen erhalten.

## Daten und Datenschutz

- Geplante Einheiten bekommen eigene Tabellen mit eigenen Zugriffsregeln unter dem Modul „Training“. `playerboard_trainings` bleibt für die Wertung: Der Zugriff darauf verlangt das Modul PlayerBoard, und gespeicherte Einträge können öffentlich sichtbar sein.
- Damit ein Training nicht zweimal angelegt wird, kann die PlayerBoard-Wertung auf eine geplante Einheit verweisen.
- Entwicklungsnotizen und Bewertungen liegen in einer eigenen Tabelle, die nur Trainer der Mannschaft lesen. RLS mit positiven und negativen Isolationstests.
- Vorher ein ADR: ADR-008 begrenzt das Mitgliederverzeichnis, und das Sportprofil geht darüber hinaus.
- Der Feldwerk-Bestand (SQLite, Schema 2) wird einmalig vom Nutzer importiert. Er enthält Daten von Kindern und kommt nie ins Repository.

## Reihenfolge

| Paket | Inhalt | Fertig, wenn |
|---|---|---|
| 1 | App-Hülle: SPA-Build, Code-Anmeldung, Konto-Löschung, Installer, Updates | Windows, Linux, Android und iOS starten, bleiben nach Neustart angemeldet und zeigen den heutigen Funktionsstand |
| 2 | Saisons, Spielerprofil, Import aus Feldwerk | Der lokale Kader ist vollständig übernommen, Fremdzugriff ist getestet ausgeschlossen |
| 3 | Modul „Training“: Übung, Einheit, Herunterladen, Offline-Lesen, PDF | Eine geladene Einheit öffnet im Flugmodus nach App-Neustart |
| 4 | Offline-Bearbeiten, Taktiktafel, Animationen, übrige Module | je Teil eigene Kriterien |

## Vor Paket 1 zu klären

Ein kurzer Versuch auf allen vier Plattformen beantwortet:

- Läuft `apps/web` ohne Server-Rendering? Betroffen sind unter anderem die öffentliche Mannschaftsseite, das Impressum, die Anmeldeprüfung über Cookies und die Route `invite/[token]`.
- Welcher Schlüsselspeicher funktioniert unter Android, iOS und unter Linux ohne Secret Service?
- Laufen Matchspace-Viewer und Bildwerkstatt in den WebViews, vor allem unter Linux?

Offene Entscheidungen:

- Stehen ein Mac und ein iPhone zum Testen bereit? Ein macOS-Runner kann die App bauen, ersetzt aber den Test auf dem Gerät nicht.
- Wie melden sich die Store-Prüfer an, ohne den Schutz der Code-Anmeldung für alle anderen zu schwächen?
- Android über den Play Store oder als APK zum Download?
- Windows-Signaturzertifikat anschaffen? Ohne warnt Windows bei der Installation.
