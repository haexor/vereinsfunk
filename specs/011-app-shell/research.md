# Research: Vereinsfunk als installierbare App

Gemessen am 2026-12-31 gegen eine Wegwerf-Instanz mit den Migrationen dieses Branches, soweit nicht anders genannt.

## 1. Oberfläche in der App

- **Entscheidung**: `nuxt generate` mit `ssr: false` im App-Build, die Dateien liegen in der App.
- **Grund**: Der Versuch unter Linux läuft damit. Paket 3 braucht Trainings ohne Netz.
- **Verworfen**: Die App zeigt die Web-Adresse an. Das wäre immer aktuell und behielte Cookies, startet aber nicht ohne Netz, gibt einer entfernten Seite Zugriff auf Gerätefunktionen und riskiert die Ablehnung im App Store als bloße Webseite.

## 2. Code-Anmeldung

- **Entscheidung**: `{{ .Token }}` zusätzlich zum Link in `magic-link.html` und `confirmation.html`, danach `verifyOtp({ email, token, type: 'email' })`.
- **Gemessen**: Derselbe Aufruf meldet neue und bestehende Konten an. Falscher und schon benutzter Code ergeben beide `otp_expired`; die Meldung nennt deshalb beide Fälle.
- Eine Anforderung für eine Adresse ohne Konto ergibt `otp_disabled`. Die Seite zeigt trotzdem den Code-Schritt, damit niemand Konten erfragen kann.
- **Code-Länge**: acht statt sechs Ziffern (`GOTRUE_MAILER_OTP_LENGTH`, Ansible-Rolle `vereinsfunk-supabase`), weil der Code eine Stunde gilt und erraten werden könnte. Das Eingabefeld nimmt 6 bis 10 Ziffern, die Reihenfolge der Umstellung ist damit egal.
- Einladungsmails bleiben beim Link. Wer im Browser angenommen hat, meldet sich in der App mit Code an.
- Produktion lädt die Vorlagen von der Web-App und hält sie im Zwischenspeicher. Nach dem Ausrollen mit einer echten Mail prüfen.

## 3. Speicher auf dem Gerät

- **Entscheidung (Betreiber, 2026-12-31)**: Eine unverschlüsselte SQLite-Datei im Datenordner der App. Die Daten sind nicht so vertraulich, dass sich der Aufwand lohnt. Nur der Rust-Kern öffnet sie. Darin liegen gewählte Gruppe, Farben und Entwürfe, ab Paket 3 die Trainings.
- **Ausnahme Anmeldetoken**: Das Erneuerungstoken liegt im Schlüsselspeicher (FR-004). Eine kopierte Datei darf nicht reichen, um als die Person angemeldet zu sein.
- **Anmeldung**: Beim Start ruft die App `refreshSession({ refresh_token })` auf und speichert bei jedem Auth-Ereignis das neue Token. Die ganze Sitzung wäre für die Windows-Anmeldeinformationen zu groß (2560 Byte je Eintrag). Ein Netzfehler löscht das Token nicht, nur eine Ablehnung durch den Dienst meldet ab.
- **Ohne Schlüsselspeicher (Linux)**: Die Sitzung gilt bis zum Beenden, und die Anmeldeseite sagt das vorher. Die SQLite-Datei funktioniert trotzdem.
- **Android**: `allowBackup=false`, damit die Datei nicht in der Google-Sicherung landet.
- **Beschädigte Datei**: verwerfen und neu anlegen. Verloren gehen nur nicht gespeicherte Entwürfe.
- **Zweiter Start**: holt das vorhandene Fenster nach vorn. Zwei Prozesse würden sich beim Erneuern der Sitzung gegenseitig abmelden.
- **Schlüsselspeicher**: Desktop `keyring` (unter Linux im Versuch geprüft). Android über ein eigenes kleines Plugin-Crate mit dem Android Keystore, nach dem Muster von `haex-android` in haex-vault. Ausweg: [tauri-plugin-keyring-store](https://github.com/s00d/tauri-plugin-keyring-store/).
- **Verworfen**: `tauri-plugin-sql` (die Oberfläche könnte beliebiges SQL ausführen), SQLCipher wie in haex-vault (siehe oben).

## 4. Gruppe, Farben und Entwürfe

- **Entscheidung**: `deviceStorage` lädt beim Start alle Einträge und schreibt jede Änderung durch. Im Browser bleibt es bei Cookie und `localStorage`; `useDeviceState` wählt den Weg.
- **Grund**: Der Server im Browserfall braucht das Cookie. In der App bleibt `document.cookie` leer (Versuch).

## 5. Externe Verweise, Dateien, Kanal verbinden

- **Entscheidung**: Ein Client-Plugin fängt Klicks auf fremde Adressen und `window.open` ab und öffnet sie im Browser des Geräts. Verweise mit `target="_blank"` auf eigene geschützte Seiten öffnen in der App, öffentliche Seiten im Browser.
- Dateien kommen heute ausschließlich über signierte Adressen. Der Browser des Geräts lädt sie herunter; die App braucht keinen Zugriff auf Dateien.
- **Kanal verbinden**: Der Start merkt sich in `oauth_states.started_in_app`, dass die App ihn ausgelöst hat. Der Rückruf führt dann auf die öffentliche Seite `/zurueck-zur-app`, die einen sechsstelligen Code zeigt. Die Person tippt ihn in der App ein.
- **Warum ein Code**: Die App und der Browser sind zwei getrennte Anmeldungen. Ohne Code könnte jemand das Verbinden starten, den Zustimmungslink einer anderen Person schicken und deren Kanal im eigenen Verein abholen. Den Code sieht nur, wer zugestimmt hat.
- **Verworfen**: eigenes Adressschema (`vereinsfunk://`). Ein AppImage meldet es nicht zuverlässig an, andere Programme können es übernehmen.

## 5a. Prüfung der Oberfläche unter Linux (2027-01-01)

Release-Build in WebKitGTK unter Xvfb mit der strengen CSP, gegen eine Wegwerf-Datenbank:

| Teil | Ergebnis |
|---|---|
| Matchspace: Worker, WebGL, Laden in Teilstücken | geht; geprüft mit einer Ersatz-Szene, weil hier keine echte vorliegt |
| Bildbearbeitung und Foto-Upload | geht, das Foto ist danach im Verein gespeichert |
| CSP-Verstöße | keine, außer auf der Nuxt-Fehlerseite für unbekannte Adressen |
| Card Creator: Freistellen | Worker, Modell und WebAssembly laufen; das Modell holt der App-Build wie das Web-Image |
| Download aus dem Fenster (Karten) | geht, die Datei landet im Download-Ordner. Unter Windows nicht geprüft |

**Offen**: Der echte Matchspace-Dienst erlaubt nur einen Ursprung (`MATCHSPACE_ORIGIN`, die Web-Adresse). Aus der App blockiert der Browser-Kern deshalb seine Antworten, Spiele und Szenen laden dort nicht. Die Ersatz-Szene oben erlaubte jeden Ursprung und hat das verdeckt. Lösen muss es der Dienst: eine Liste, die `tauri://localhost` und `http://tauri.localhost` enthält.

## 6. Konto löschen

- **Problem**: Über 70 Spalten verweisen auf `profiles`, die meisten ohne Löschregel. Ein hartes Löschen scheitert (gemessen) oder nähme dem Verein seine Nachweise.
- **Entscheidung**: Zwei Schritte. `delete_account` räumt in einer Transaktion Mitgliedschaften, Verknüpfungen und Namen ab. Danach `auth.admin.deleteUser(id, true)`.
- **Gemessen**: Das weiche Löschen ersetzt die Adresse durch einen Hash, leert die Metadaten und beendet alle Sitzungen. Es ist wiederholbar, und dieselbe Adresse kann sich neu registrieren.
- **Lücke, gemessen**: Ein ausgestelltes Zugriffstoken gilt bis zu eine Stunde weiter. Ohne Mitgliedschaften sieht es keine Vereinsdaten. Trigger verhindern, dass ein gelöschtes Konto neue Mitgliedschaften bekommt, und das Profil ist nicht mehr änderbar.
- **Anderes Gerät**: verliert die Vereinsdaten beim nächsten Laden, die Sitzung spätestens beim nächsten Erneuern.

## 7. Updates und Auslieferung

- **Entscheidung**: Tauri-Updater für Windows und Linux, Dateien und `latest.json` in GitHub-Releases (das Repository ist öffentlich). Tags heißen `app-v…`; `images.yml` hört nur auf `v*`.
- Der Updater unterstützt Android nicht ([README](https://github.com/tauri-apps/tauri-plugin-updater)); dort aktualisiert der Play Store.
- Bauen und Signieren laufen für Android in getrennten Jobs, damit Build-Skripte den Schlüssel nie sehen.
- **Mindestversion**: `GET /v1/app-version` nennt sie; der Wert steht im Code und wird mit dem Bruch zusammen geändert.

## 8. Play Store

- Ein Konto muss sich in der App und über eine Web-Adresse löschen lassen ([Übersicht](https://ontesters.com/blog/google-play-account-deletion-in-app-path-and-web-link)). Deshalb gibt es `/konto-loeschen` ohne Anmeldung.
- Neue private Entwicklerkonten brauchen einen Test mit 12 Personen über 14 Tage. Organisationskonten gelten als ausgenommen, brauchen aber eine D-U-N-S-Nummer ([Vergleich](https://primetestlab.com/blog/personal-vs-organization-google-play-account-12-testers)). Beides sind Angaben Dritter; vor dem Anlegen bei Google nachlesen.

## 9. Zugang für Store-Prüfer

- **Entscheidung**: Ein einzelnes Demo-Konto mit langem Passwort in einem Demo-Verein ohne echte Daten. Für genau die in `NUXT_PUBLIC_DEMO_EMAIL` hinterlegte Adresse prüft der Code-Schritt das Passwort, statt eine Mail zu schicken.
- **Grund**: Andere Konten haben kein Passwort, ihr Schutz ändert sich nicht. Das Passwort steht nur in der Play Console.
- **Verworfen**: fester Code auf dem Server, weil das eine Ausnahme in der Anmeldung selbst wäre.
- Der Demo-Verein hat keine verbundenen Kanäle, es kann also nichts veröffentlicht werden.

## 10. Was aus haex-vault kommt

Gelesen im Stand `2cef91fa3` (haex-vault) und `1a4e0a0` (haex-crdt).

| Teil | Übernommen? |
|---|---|
| Tauri 2, Nuxt ohne Server, `@haex-space/ui` | ja, Vereinsfunk nutzt dieselben Bausteine |
| SQLite im Rust-Kern | ja, ohne die Verschlüsselung |
| Oberfläche spricht nur über enge Befehle mit dem Kern | ja |
| Ein Plugin-Crate für Android-Code, `gen/android` eingecheckt (dort ADR-0010) | ja |
| Strenge CSP statt `null` | ja |
| Release: Tag muss auf `main` liegen und zur Version passen, erst Vorabversion, dann freigeben; Android getrennt bauen und signieren | ja, in kleiner Form |
| Eigene Paketquellen (APT, DNF, Homebrew) | nein, die App aktualisiert sich selbst (FR-010) |
| Passwort beim Öffnen | nein, die App startet angemeldet |
| `haex-crdt` und Abgleich direkt zwischen Geräten | nein |

**Warum kein `haex-crdt`**: In haex-vault gehören alle Geräte einer Person, jedes Gerät darf alles ändern, und Änderungen werden spaltenweise zusammengeführt. In Vereinsfunk teilen sich viele Personen mit verschiedenen Rechten einen Verein. Ob eine Änderung erlaubt ist, muss der Server entscheiden, Rechte können entzogen werden, und freigegebene Beiträge dürfen sich nie ändern. Eine Zusammenführung auf den Geräten würde das umgehen.

**Stattdessen**: Die lokale Datei ist eine Kopie dessen, was die Person sehen darf. Offline-Bearbeiten (Paket 4) schreibt Änderungen in eine Warteschlange in derselben Datei. Die API prüft sie beim nächsten Kontakt wie jede andere Anfrage.

**Umfang**: SQLite hält, was offline gebraucht wird, zuerst die Trainings. Die übrigen Seiten laden wie im Browser von der API. Alles lokal zu führen hieße, jede Seite für App und Browser doppelt anzubinden, weil der Browser diese Datei nicht hat.
