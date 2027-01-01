# Quickstart: Prüfen

Voraussetzung: lokale Supabase, API und Web-App laufen. Für die App zusätzlich Rust und unter Linux `webkit2gtk-4.1`.

## Automatisch

```bash
pnpm lint && pnpm typecheck && pnpm test && pnpm build
pnpm db:test                                   # Kontolöschung, Isolation
pnpm --filter @vereinsfunk/native tauri build  # App-Paket
```

## 1. Konto löschen (Browser)

1. Als einzige Inhaberin unter „Profil“: Statt des Knopfs steht dort, dass zuerst eine andere Person Vereinsinhaber werden muss.
2. Mit einem Trainerkonto löschen und bestätigen: Die Person ist abgemeldet, eine neue Anmeldung geht nicht.
3. Als Admin „Mitglieder“ öffnen: Die Person steht noch da, ohne Zugang. Ihre Beiträge sind unverändert.
4. Mit derselben Adresse neu registrieren: ein leeres, neues Konto.
5. Dieses Konto ohne Verein unter `/konto-loeschen` löschen: Die Seite bestätigt es.

## 2. Code-Anmeldung

1. Anmelden und den Code aus der Mail eintippen: angemeldet.
2. Den Code noch einmal oder falsch eingeben: Meldung und „Neuen Code schicken“.
3. Den Link aus einer neuen Mail öffnen: meldet weiterhin an.
4. Unbekannte Adresse: dieselbe Anzeige wie bei einer bekannten.

## 3. App (je Plattform)

1. Anmelden, Mannschaft wählen, App beenden, öffnen: angemeldet, gleiche Mannschaft und Farben.
2. Flugmodus, App öffnen: „Keine Verbindung“. Netz an, „Erneut versuchen“: angemeldet.
3. Linux ohne Schlüsselbund: Hinweis vor der Anmeldung, nach dem Neustart abgemeldet.
4. Alle Menüpunkte öffnen, dazu Matchspace-Szene, Fotobearbeitung, Foto hochladen (Android: Kamera), Vertrag herunterladen.
5. Kanal verbinden: Der Browser öffnet sich und zeigt am Ende einen Code. Nach der Eingabe in der App erscheint die Kontoauswahl. Ein falscher Code wird abgelehnt.
6. Angemeldet `device.db` mit `sqlite3` öffnen: Es steht kein Token darin.
7. Abmelden: `device.db`, Schlüsselspeicher und `localStorage` sind leer.
8. Den Eintrag im Schlüsselbund löschen, App öffnen: Anmeldung statt Fehler.
9. App zweimal starten: Das vorhandene Fenster kommt nach vorn.

## 4. Updates (Windows, Linux)

1. Eine Version installieren, eine höhere veröffentlichen, App öffnen: „Neue Version bereit“, danach angemeldet.
2. Paket mit falscher Signatur: Das Update wird abgelehnt.
3. Mindestversion lokal anheben: „Version zu alt“ mit dem Weg zum Update.
