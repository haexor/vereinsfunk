# App: Versionen und ältere Installationen

Installierte Apps laufen weiter, wenn API und Web-App schon neuer sind. Bauen und Ausprobieren
beschreibt `apps/native/README.md`.

## Regeln für API-Änderungen

- **Neue Felder in Antworten** sind erlaubt. Antwort-Schemas lehnen unbekannte Felder deshalb nicht ab.
  Für alles, was die App beim Start liest, prüft das `packages/contracts/src/olderApps.test.ts`. Kommt
  beim Start eine Antwort dazu, gehört ihr Schema in diese Liste.
- **Neue Werte in Aufzählungen** brechen ältere Apps, wenn sie in einer Antwort stehen.
- **Felder entfernen, umbenennen oder neu verlangen** bricht ältere Apps. Das gilt auch für Tabellen
  und Funktionen, die die Oberfläche direkt über Supabase liest.

## Mindestversion

`GET /v1/app-version` nennt die älteste Version, die noch funktioniert. Die App startet diese Prüfung
ohne sie abzuwarten; Sitzungs-, Profil- und Vereinsdaten können daher schon geladen werden, bevor eine
alte Version den Hinweis „Version zu alt“ zeigt. Der Hinweis blockiert anschließend weitere Bedienung.

Bei einem Bruch:

1. Die neue App-Version veröffentlichen, die mit dem alten und dem neuen Stand umgehen kann.
2. Zusammen mit dem Bruch `MINIMUM_APP_VERSION` in `apps/api/src/routes/appVersion.ts` anheben.

Schlägt die Abfrage fehl, startet die App normal.

**Noch nicht anheben:** „Neue Version laden“ führt auf `/app`. Diese Seite kommt erst mit den Installationspaketen
(specs/011, T043) und muss dann ohne Anmeldung erreichbar sein.

## Version der App

Sie steht in `apps/native/package.json` und `apps/native/src-tauri/Cargo.toml`. Beide gleich halten.
