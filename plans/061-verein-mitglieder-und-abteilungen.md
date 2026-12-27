# 061 – Verein: eine Liste, eine Seite je Person

## Ergebnis

Wer zum Verein gehört, steht in einer Liste. Jede Person hat eine Seite. Dort steht, ob sie auf Fotos gezeigt werden darf, was sie in Vereinsfunk tun darf und was über sie gespeichert ist.

- **Mitglieder `/mitglieder`:** alle Personen der gewählten Gruppe, mit und ohne Konto. Suche und drei Filter: Alle, Einwilligung offen, Mit Zugang.
- **Personenseite `/personen/[id]`:** Einwilligung, Zugang und Angaben an einem Ort, mit genau den Knöpfen, die gerade sinnvoll sind.
- **Person hinzufügen:** ein kurzes Formular. Der Name genügt; Einwilligung und Zugang folgen auf der Personenseite.
- **Abteilungen `/struktur`:** Gliederung zum Überblicken. Umbenennen, Archivieren und Regeln liegen auf der Seite der Gruppe.

Das Menü im Bereich Verein hat danach fünf Punkte: Kalender, Mitglieder, Abteilungen, Marke, Einstellungen. „Einwilligungen“ und die Reiter unter „Mitglieder“ entfallen.

Klickbarer Entwurf (nur mit Freigabe des Betreibers): <https://claude.ai/artifact/UoqCTfrU2yFMEQVrYrToSk>

**Nicht enthalten:** Kalender, Marke und Einstellungen (eigenes Folgepaket), Kader im PlayerBoard, Selbstverwaltung durch Mitglieder oder Eltern, Mitgliedsbeiträge.

## Ausgangslage und Evidenz

Geplant auf `9b2fbe3` am 2026-12-26.

1. **Eine Person, vier Orte.** Konto und Rollen stehen auf `/mitglieder`, Name und Geburtsjahr auf `/verzeichnis`, die Einwilligung auf `/einwilligungen`, Trikot und Position auf `/playerboard/kader`. Keine der drei Vereinsseiten verlinkt auf die anderen.
2. **Niemand sieht, wo Einwilligungen fehlen.** `/einwilligungen` zeigt keine Liste. Den Stand erfährt man nur, indem man Personen einzeln auswählt.
3. **Dieselbe Person wird zweimal ausgewählt.** „Papiererklärung hinterlegen“ und „Digital anfragen“ sind zwei Formulare nebeneinander, jedes mit eigener Personenauswahl und denselben Zwecken.
4. **Formulare stehen vor den Personen.** `/mitglieder` beginnt mit dem Einladen; auf `/verzeichnis` stehen Filter und Anlegen als eigene Karten um die Liste.
5. **Einladen ist erlaubt, aber nicht erreichbar.** `department_admin` und `team_manager` haben `member.invite`. Der Menüpunkt `/mitglieder` verlangt `organization.manage` (`modules/frameworkNavigation.ts`). Der Kader verweist Trainer zum erneuten Senden trotzdem auf „Mitglieder“.
6. **Konto und Person bleiben getrennt.** `directory_people.profile_id` wird nur beim Annehmen einer Einladung aus dem Kader gesetzt. `create_invitation` lehnt andere Personen mit `directory_person_not_in_team` ab.
7. **Die Struktur zeigt alles auf einmal.** Namen, Speicher und zwei Richtlinien wiederholen sich bei jeder Abteilung und jedem Team, dazu Wörter wie „geerbt (erlaubt)“.

## Fachliches Modell

### Person und Konto

- **Person** ist eine Zeile in `directory_people`. Sie braucht kein Konto.
- **Zugang** ist ein Konto mit Rollen in Verein, Abteilung oder Mannschaft. Die Oberfläche nennt Rollen **Aufgaben** und beschreibt jede in einem Satz.
- Beide bleiben getrennte Daten (ADR-008). Die Liste zeigt sie als eine Zeile, wenn `profile_id` sie verbindet.
- Ein Konto ohne Person bleibt eine eigene Zeile mit eigener Seite (`/mitglieder/konto/[id]`). Dort kann die Leitung es von Hand mit einer Person verbinden. Die Seite schlägt nur bei gleicher E-Mail-Adresse eine Person vor und verbindet nie von selbst.
- Wer eine Person einlädt, verbindet Konto und Person beim Annehmen.
- Der Name eines Kontos gehört der Person selbst. Sind beide verbunden, zeigt die Liste den Namen aus dem Verzeichnis.

### Einwilligung

Die Liste zeigt genau einen Stand je Person. Wie im Medien-Gate zählt jede Einwilligung, die heute gilt und weder abgelöst noch widerrufen ist. Erst wenn keine gilt, entscheiden Anfrage, Ablehnung oder Widerruf.

| Stand | Bedingung | Filter „Einwilligung offen“ |
|---|---|---|
| Fotos erlaubt | `valid`, mit Zweck Social Media oder Website und Medienart Foto | nein |
| Nur eingeschränkt | `valid`, aber keiner dieser Zwecke oder kein Foto | nein |
| Läuft ab | `expiring_soon` | ja |
| Angefragt | keine gültige Einwilligung, offene Anfrage | ja |
| Einwilligung fehlt | nichts gespeichert, `expired`, `guardian_missing`, `imported_unverified` | ja |
| Gilt noch nicht | `not_yet_valid` | nein |
| Keine Fotos | widerrufen oder eine Anfrage abgelehnt, und keine neuere Einwilligung | nein, die Person hat entschieden |

- Der Stand ist eine Orientierung. Ob ein Bild erscheinen darf, prüft weiter das Medien-Gate für Kanal, Zweck und Anlass.
- „Per E-Mail anfragen“ und „Formular hinterlegen“ teilen sich die Angaben zum Umfang.
- Bei Minderjährigen unterschreiben Erziehungsberechtigte. Beim Hinterlegen bestätigt die Leitung das ausdrücklich mit einem eigenen Haken; er ist ein Nachweis und wird nicht durch einen Hinweistext ersetzt. Die Eltern-Adresse gehört nur zur Anfrage und kommt nicht ins Verzeichnis (054).
- Nach dem Speichern bietet die Seite die nächste Person ohne Einwilligung an. So lässt sich ein Stapel Formulare am Stück eintragen.
- Personen mit Status „Ausgetreten“ stehen nicht in der Liste und in keinem Filter. Die Suche findet sie über „Ausgetretene einbeziehen“.

### Wer sieht was

Neue Rechte gibt es nicht. Jede Seite zeigt nur, was die Person heute schon lesen oder tun darf.

| Teil | Recht |
|---|---|
| Personen und Angaben | `directory.read` in der Gruppe der Person |
| Stand der Einwilligung | `consent.manage` oder `post.edit`, wie `GET /v1/consents` |
| Einwilligung hinterlegen, anfragen, widerrufen | `consent.manage` |
| Zugang und Aufgaben | `member.invite` oder `member.remove` in der Ebene der Aufgabe |
| Vertrauen bei Beiträgen | Verwaltung der Ebene; nur mit aktivem Modul Social Media |

Eine Ausnahme vom Satz oben: Trainer dürfen Aufgaben ihrer Mannschaft vergeben und entziehen, können sie wegen `team_memberships_select` aber nicht lesen. Die API liefert ihnen künftig die Aufgaben **ihrer** Mannschaft, nicht die in anderen Gruppen.

## Technischer Entwurf

```text
/mitglieder ──> GET /v1/organizations/:id/people?departmentId&teamId&filter&q&includeLeft&offset
                Person, Stand der Einwilligung, Aufgaben, Zähler je Filter
Seite       ──> GET /v1/people/:id/record          Angaben, Einwilligung, offene Anfrage, Recht zum Pflegen; Aufgaben ab PR 3
            ──> GET /v1/people/:id/profile         vorhanden, Punkte und Spiele
Schreiben   ──> vorhandene Routen für Verzeichnis, Einwilligungen, Anfragen, Mitgliedschaften, Einladungen
```

1. **Lesen über die API, seitenweise.** Die Personen kommen mit den Rechten der anfragenden Person aus der Datenbank. Einwilligungen und Aufgaben liest die API danach für den Verein und gibt nur heraus, was die Person sehen darf. So brauchen die Zähler auch bei großen Vereinen nur wenige Abfragen. Heute lädt der Browser drei vollständige Listen.
2. **Suche und Zähler** rechnet der Server; der Browser hat nie alle Personen.
3. **Erlaubte Schritte** berechnet der Server je Person, wie bei `GET /v1/posts/:id`.
4. **Einladen einer Person.** `create_invitation` nimmt eine Verzeichnisperson an, wenn sie im Kader der Mannschaft steht oder die einladende Person sie mit `directory.read` lesen darf. `accept_invitation` verbindet sie bereits.
5. **Konto verbinden** über `PATCH /v1/directory-people/:id` mit `profileId`. Von Hand lässt sich ein Konto nur mit einer Person verbinden; das prüft die API. Einen eindeutigen Index gibt es nicht: Geschwister nutzen oft das Konto eines Elternteils, und Einladungen verbinden dann beide Kinder damit. Hat die Adresse in der Gruppe schon ein Konto, bietet die Seite nach Rückfrage das Verbinden an (`POST /v1/people/:id/account`).
6. **Zwischenspeicher.** Beide Antworten sind personenbezogen: `Cache-Control: private, no-store`. Suchbegriffe stehen nicht in Logs.

## Verbleib der heutigen Seiten

| Heute | Danach |
|---|---|
| `/mitglieder` | die neue Liste, sichtbar mit `directory.read` oder `member.invite` |
| `/verzeichnis` | leitet auf `/mitglieder` |
| `/einwilligungen` | leitet auf `/mitglieder?filter=einwilligung` |
| `/personen/[id]` | eine Seite für alle Einstiege, auch aus dem PlayerBoard; jeder Teil erscheint nur mit Recht |
| `/struktur` | Menüpunkt „Abteilungen“ mit Seite je Gruppe |

Links auf die alten Adressen in `PhotoAttachment.vue`, `playerboard/einstellungen.vue` und `datenschutz/anfragen.vue` ziehen mit um. Offene Einladungen stehen als „eingeladen“ in der Liste; „Erneut senden“ und „Zurückziehen“ liegen auf der Personenseite.

## Wiederverwendung

| Vorhanden | Verwendung |
|---|---|
| `evaluateConsent`, `computeConsentRecordStatus` | Stand der Einwilligung |
| `membershipCapabilities`, `resolveRolesForScopes` | erlaubte Schritte bei Aufgaben |
| `createInvitation` | Zugang geben |
| Logik aus `MemberList.vue` (Rolle, Befristung, Vertrauen) | Karte „Zugang“ |
| `PageHeader`, `ListRow`, `EmptyState`, `GroupLogo`, `ConfirmDialog`, `Select*` | Oberfläche |
| `useScope()` | Die Gruppenwahl oben bestimmt die Liste; einen zweiten Abteilungsfilter gibt es nicht |

Neu und in `DESIGN.md` einzutragen: Filterleiste mit Suche, Karte „Einwilligung“, Karte „Zugang“. Die drei großen Seiten (`mitglieder.vue` 534, `einwilligungen.vue` 492, `verzeichnis.vue` 414 Zeilen) entfallen in ihrer heutigen Form.

## Umsetzung

Jeder PR ist für sich auslieferbar. Die alten Seiten verschwinden erst, wenn ihre Aufgabe umgezogen ist.

### PR 1 – Eine Liste

- `GET /v1/organizations/:id/people`, Suche, Filter, Stand der Einwilligung, Aufgaben.
- `/mitglieder` zeigt die Liste, `/verzeichnis` und `/einwilligungen` bleiben vorerst erreichbar.
- „Person hinzufügen“ als eigener Schritt.
- Rollen, Einladungen und Vertrauen liegen bis PR 3 unverändert auf `/mitglieder/zugang` (Reiter „Zugang“). Dort stehen bis dahin auch die offenen Einladungen.

Prüfung: Isolationstest zwischen zwei Vereinen und zwei Mannschaften; Trainer sieht keine Aufgaben fremder Gruppen; jeder Einwilligungsstatus ergibt genau einen Stand; mehr als 1000 Personen; ein Ladefehler sieht nicht wie eine leere Liste aus.

### PR 2 – Personenseite mit Einwilligung und Angaben

- `GET /v1/people/:id/record`, Karten „Einwilligung“ und „Angaben“, Weiter zur nächsten Person.
- `/verzeichnis` und `/einwilligungen` leiten um, der Menüpunkt „Einwilligungen“ entfällt.
- „Mit Zugang“ zeigt auch Ausgetretene, die noch Zugang haben, mit dem Hinweis „Ausgetreten“.
- Bei Minderjährigen unterschreiben die Eltern, sonst die Person selbst; die Seite fragt nicht mehr danach. „Ändern“ gibt es nur für ein Formular auf Papier. Ein neues Formular löst frühere Formulare ab. Ein Widerruf beendet alle geltenden Einwilligungen der Person.

Prüfung: Spielerin sieht auf derselben Adresse weiter nur Punkte und Spiele; ohne `consent.manage` gibt es keine Knöpfe und die API lehnt ab; unbekannte und nicht sichtbare Person antworten gleich; Widerruf hält geplante Beiträge an. Playwright: drei Formulare nacheinander eintragen, Desktop und 390 px.

### PR 3 – Zugang

- Karte „Zugang“: einladen, Aufgaben vergeben, befristen und entziehen, Vertrauen bei Beiträgen, Konto verbinden.
- Migration für `create_invitation`.
- Offene Einladungen ohne Person, etwa vom Assistenten, stehen unter der Mitgliederliste.
- Der Reiter „Zugang“ entfällt; `/mitglieder/zugang` führt zur Liste mit dem Filter „Mit Zugang“.
- Trainer und Abteilungsleitungen erreichen das Einladen.

Prüfung: pgTAP für fremde Person, fremde Mannschaft, gesperrtes Einladungsrecht und doppeltes Konto; niemand vergibt eine Aufgabe über der eigenen; die letzte Vereinsinhaberin lässt sich nicht entfernen.

### PR 4 – Abteilungen

- `/struktur` als Übersicht mit Logo, Name und Anzahl; Seite je Gruppe mit Umbenennen, Archivieren, Löschen, Speicher und den zwei Regeln in Alltagssprache.
- Ist eine Regel von der Ebene darüber gesperrt, nennt die Seite diese Ebene.
- Der Verein hat ebenfalls eine Seite. Dort liegen die Regeln für alle Gruppen; sichtbar für die Vereinsleitung.
- Die Anzahl kommt aus `GET /v1/organizations/:id/group-sizes` und zählt genau die Personen der Mitgliederliste.
- Eine Mannschaft ohne eigene Rolle ist oben nicht wählbar. „Mitglieder ansehen“ führt dort zur Liste der Abteilung und heißt auch so.
- Die Regel für Beiträge erscheint nur mit Social Media.

Prüfung: Regeln wirken wie bisher (vorhandene Tests zu `policy_settings`); archivierte Gruppen bleiben auffindbar; Tastatur und 390 px.

## Betrieb und Wiederherstellung

- **Migrationen und RLS:** keine neue Tabelle. PR 3 ändert eine Funktion und ergänzt eine zweite zum Verbinden eines Kontos.
- **Datenschutz:** Es werden keine neuen Angaben gespeichert. Neu ist, dass Name, Aufgaben und Einwilligung zusammen erscheinen; die Rechte je Teil verhindern, dass jemand dadurch mehr erfährt. Auskunft und Löschung laufen weiter über `/datenschutz/anfragen`.
- **Audit:** Alle Schreibwege sind vorhandene Routen und protokollieren bereits.
- **Rückweg:** PR 1, 2 und 4 lassen sich einzeln zurücknehmen. Bei PR 3 bleiben gesetzte Verbindungen gültig, wenn die Oberfläche zurückgenommen wird.

## Risiken

- **Leck durch Zusammenführen:** Eine Antwort mit drei Datenarten verrät leicht zu viel. Jeder Teil hat deshalb eine eigene Rechteprüfung und einen eigenen negativen Test.
- **Falsche Person verbunden:** Ein verbundenes Konto entscheidet mit, ob Beiträge als von Minderjährigen verfasst gelten (`authz.is_profile_minor`). Verbinden braucht darum eine Bestätigung, ist rückgängig zu machen und steht im Audit.
- **Gewohnte Wege:** Wer „Einwilligungen“ im Menü sucht, findet sie nicht mehr. Die alte Adresse führt zum passenden Filter.
