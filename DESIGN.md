# DESIGN.md: Aussehen und Verhalten von Vereinsfunk

Dieses Dokument nennt Tokens, Komponenten und Layouts mit ihrem Ort und wiederholt keine Werte. Die
Werte stehen im Code. Abschnitt 8 nennt, was entschieden, im Code aber noch nicht umgesetzt ist.

**Extends**: `@haex-space/ui` (`DESIGN.md` im Paket)

Von dort kommen die Bausteine `Shadcn*` und `Ui*` und die Rollen der Farben. Hier steht nur, was
Vereinsfunk ergänzt oder anders macht. Drei Abweichungen gelten überall:

- Die Farbwerte der Rollen sind die von Vereinsfunk, nicht die von haex.
- Das `theme.css` des Pakets ist nicht eingebunden. Es würde Abstände und Schriftgrößen der ganzen App ändern.
- Es gibt nur das helle Schema, und die Schriften sind eigene (Abschnitt 3).

## 1. Charakter

Ein ruhiges Arbeitswerkzeug für Ehrenamtliche: helle, warme Fläche, helle Karten mit feiner Linie,
runde Ecken. Farbe hebt die Hauptaktion und Zustände hervor und schmückt nicht. Texte sind deutsch,
kurz und sagen, was als Nächstes zu tun ist.

## 2. Farben und Tokens

**Werte stehen in**: `apps/web/app/assets/css/main.css`

| Token | Verwendung |
| ----- | ---------- |
| `primary` | Hauptaktion und aktive Auswahl, in der Farbe der gewählten Gruppe |
| `forest` | Produktfarbe: Links, Symbole, Balken und eigene Mannschaft in Diagrammen |
| `lime` | Akzent auf dunkler Fläche, Fokusring, Textauswahl; kein Text auf heller Fläche |
| `coral` | Seltener Akzent; kein Fehlerzeichen |
| `oat` | Seitenhintergrund |
| `ink` | Haupttext |
| `brand`, `brand-accent` | Marke der gewählten Gruppe, nur in der Shell; Werte setzt `composables/useBrands.ts` |
| `on-brand`, `on-brand-accent` | Lesbarer Text auf diesen Flächen, berechnet |
| `--paper`, `--line` | Kartenfläche und feine Linien im handgeschriebenen CSS |

**Marke der Gruppe:** `primary` zeigt in Vereinsseiten die Hauptfarbe der gewählten Gruppe, in Anmeldung und
Plattformverwaltung `forest`. Ist die Farbe für weiße Schrift oder als Schrift auf einer Karte zu hell (unter
4,5:1), tritt `ink` an ihre Stelle; die Hauptleiste zeigt die Marke trotzdem (`utils/sidebarBrand.ts`).
Eine aktive Auswahl ist gefüllt (`bg-primary` mit weißer Schrift) oder umrandet
(`border-primary bg-primary/10 text-ink`). Farben für Zustände und Diagramme folgen nie der Marke.

Die Rollen aus `@haex-space/ui` (`primary`, `muted`, `border`, `destructive` …) liegen in derselben Datei
auf diesen Farben. Neue Oberflächen verwenden die Rollen. `muted-foreground` ist der einzige Grauton für
Nebentext, `muted` eine ruhige Fläche.

**Zustände:**

- **Rot** (`destructive`, `error`) heißt Fehler: eine Aktion ist fehlgeschlagen oder eine Eingabe ist falsch.
- **Gelb** (`warning`) heißt Hinweis oder Warnung: nichts ist fehlgeschlagen, etwas verdient Aufmerksamkeit.
- **Grün** (`success`) heißt Erfolg.

Neue Oberflächen schreiben keinen Farbwert als Literal. Ausnahmen stehen in Abschnitt 8.

## 3. Typografie

`font-display` für Überschriften und große Zahlen, `font-sans` für alles andere. Beide Schriften sind
selbst gehostet (`apps/web/nuxt.config.ts`).

| Stufe | Verwendung |
| ----- | ---------- |
| `text-3xl` | Seitentitel, nur über `PageHeader` |
| `text-base`, `text-lg`, `text-xl` | Titel von Karten und Abschnitten, Kennzahlen |
| `text-sm` | Fließtext und Eingaben |
| `text-xs` | Beschriftungen, Nebentext, kompakte Listen |
| `.eyebrow` | Kleine Zeile über einem Titel, nur außerhalb der App-Shell |

`text-xs` ist die kleinste Stufe. Einzige Ausnahme ist `.eyebrow`.

## 4. Komponenten

**Gemeinsame Komponenten liegen in**: `@haex-space/ui`, `apps/web/app/components/` und
`apps/web/app/components/ui/`

| Komponente | Verwendung | Verhalten | Pfad |
| ---------- | ---------- | --------- | ---- |
| `ShadcnButton` | Jede Aktion | `default` für die Hauptaktion, `outline` und `ghost` für ruhige, `destructive` für Löschen | `@haex-space/ui` |
| `UiInput`, `UiTextarea` | Eingaben in neuer Oberfläche | Beschriftung und Fehlertext gehören zum Feld | `@haex-space/ui` |
| `ConfirmDialog` | Bestätigung vor Löschen, Widerrufen und Verwerfen | über `confirmAction()` öffnen, mit freiwilligem Grund über `confirmWithReason()`; der Knopf ist rot, mit `isHarmless` in der Hauptfarbe; nie selbst einsetzen | `components/ConfirmDialog.vue` |
| `Select*` | Auswahl aus einer festen Liste | Tastatur und Fokus über reka-ui | `components/ui/select/` |
| `SearchableSelect` | Auswahl aus einer langen oder gruppierten Liste | Suchfeld, Gruppen | `components/SearchableSelect.vue` |
| `PageSaveFab` | Speichern einer ganzen Seite | über `usePageSaveFab` anmelden, nie selbst einsetzen | `components/PageSaveFab.vue` |
| `AppStartNotice` | Ganze Seite, wenn die installierte App nicht starten kann | nur `app.vue` setzt sie ein; nennt den Grund und genau einen nächsten Schritt | `components/AppStartNotice.vue` |
| `PageHeader` | Kopf jeder Seite, immer als Erstes | `title` heißt wie der Menüpunkt; darunter setzt er selbst die Reiter, dann ein Satz (Standard-Slot) und `note`; Knöpfe und Auswahl in `actions`; Detailseiten bekommen mit `back-to` und `back-label` einen Pfeil links im Rand; der Kopf steht auch, während die Seite lädt | `components/PageHeader.vue` |
| `EmptyState` | Leere Liste oder fehlende Auswahl | ein Satz, optional Symbol; nie für Ladefehler | `components/EmptyState.vue` |
| `GroupLogo` | Logo von Verein, Abteilung oder Mannschaft | Initialen ohne Logo, leere Kachel beim Laden | `components/GroupLogo.vue` |
| `PageTabs` | Unterseiten eines Menüpunkts | `PageHeader` setzt sie unter den Titel, nie selbst einsetzen; der Titel ist dann der Menüpunkt; auf Detailseiten fehlen sie | `components/PageTabs.vue` |
| `AreaMenu` | Menü des aktiven Bereichs | Spalte, auf dem Telefon eine Zeile zum Wischen | `components/AreaMenu.vue` |
| `ListRow` | Zeile einer Liste, die zu etwas führt | Zeichen links, Titel, bei Bedarf eine zweite Zeile, rechts die Aktion als Wort oder ein Zustand (Slot `action`); die ganze Zeile ist der Link, ohne `to` ist sie keiner | `components/ListRow.vue` |
| `ListFilterBar` | Suche und Filter über einer langen Liste | Filter sind Knöpfe mit Anzahl; der Standard-Slot erscheint nur bei laufender Suche; die Gruppe wählt man oben, nie hier; der gewählte Filter steht in der Adresse; ohne `search-label` nur Filter | `components/ListFilterBar.vue` |
| `CalendarDayList` | Einträge des Kalenders nach Tagen | ein Abschnitt je Tag mit `ListRow`; links die Uhrzeit, rechts Ergebnis oder Stand des Beitrags; Absagen stehen in der zweiten Zeile | `components/CalendarDayList.vue` |
| `CalendarMonth` | Kleiner Monat zum Springen auf einen Tag | Punkt = an dem Tag steht etwas; nochmaliges Wählen zeigt wieder den ganzen Monat; nur neben der Liste ab `lg`, auf dem Handy reicht die Liste | `components/CalendarMonth.vue` |
| `CalendarEntryForm` | Spiel oder Termin anlegen und ändern | eigene Seite; „Für“ zeigt nur Gruppen, in denen die Person eintragen darf; das Ergebnis erscheint erst beim Ändern; Löschen steht unter dem Formular, Absagen auf der Seite des Eintrags | `components/CalendarEntryForm.vue` |
| `BrandPreview` | So sehen Beitrag und Knopf mit dem Entwurf der Marke aus | folgt jeder Änderung vor dem Speichern; am Computer neben den Feldern, am Telefon darüber | `components/BrandPreview.vue` |
| `BrandGroupRules` | Was Gruppen darunter an der Marke ändern dürfen | ein Schalter; beim Verein darunter drei Knöpfe für Logo, Farben, Schrift | `components/BrandGroupRules.vue` |
| `PersonConsentCard` | Einwilligung einer Person | die Überschrift ist der Stand, darunter ein Satz und nur die Schritte, die dazu passen; ohne `consent.manage` keine Knöpfe; nach dem Speichern führt „Weiter mit …“ zur nächsten offenen Person | `components/PersonConsentCard.vue` |
| `PersonAccessCard` | Zugang einer Person oder eines Kontos | die Überschrift ist der Stand, darunter jede Aufgabe mit Ort, Frist und einem Satz; angeboten wird nur, was die API erlaubt; Entziehen, Zurückziehen und Trennen fragen vorher | `components/PersonAccessCard.vue` |
| `GroupModules` | Module von Verein, Abteilung oder Mannschaft | ein Schalter je Modul; ist es weiter oben oder im Tarif aus, steht der Grund da statt eines Schalters; eine eigene Auswahl lässt sich zurücknehmen | `components/GroupModules.vue` |
| `GroupRules` | Regeln von Verein, Abteilung oder Mannschaft | ein Schalter je Regel (`ShadcnSwitch`) mit einem Satz, was ausgeschaltet gilt; hat eine Ebene darüber sie ausgeschaltet, steht deren Name da statt eines Schalters | `components/GroupRules.vue` |
| `PermissionSwitches` | Rechte einer Zuteilung | oben der Admin-Schalter, darunter je Recht ein Schalter; Gesperrtes zeigt den Stand als Wort mit Grund; jeder Schalter speichert sofort | `components/PermissionSwitches.vue` |
| `IntegrationConflictList` | Offene Fragen einer Datenquelle | die Frage in Alltagssprache, beide Werte, „So lassen“ und „Nicht mehr fragen“; kein „Übernehmen“, weil die Antwort keine Daten ändert | `components/IntegrationConflictList.vue` |
| `IntegrationRunHistory` | Verlauf einer Datenquelle | Zeitpunkt, ob nur nachgesehen oder übernommen, Ergebnis in Worten | `components/IntegrationRunHistory.vue` |
| `IntegrationMappingRowsEditor` | Spalten einer Datei zuordnen | je Zeile Spaltenname und Feld | `components/IntegrationMappingRowsEditor.vue` |
| `ClubAdminGate` | Seite nur für die Vereinsleitung | ein Satz statt der Seite beim Laden, ohne Recht und nach einem Ladefehler | `components/ClubAdminGate.vue` |
| `LegalOrganizationProfileForm` | Angaben im Impressum | drei Gruppen (Verein, Anschrift und Kontakt, Register), ein „Speichern“; die Freigabe ist ein eigener Schalter | `components/LegalOrganizationProfileForm.vue` |
| `RetentionSettingsForm` | Löschfristen | je Frist ein Feld mit den Grenzen darunter | `components/RetentionSettingsForm.vue` |
| `ProcessingRecordForm` | Verarbeitung anlegen und bearbeiten | dieselben Felder für beides | `components/ProcessingRecordForm.vue` |
| `ProcessorAgreements` | Dienstleister mit Vertrag | Liste, Formular erst auf „Dienstleister hinzufügen“ | `components/ProcessorAgreements.vue` |
| `LegalAuditChain` | Änderungsprotokoll prüfen | „Jetzt prüfen“ und „Versiegeln“, das Ergebnis in einem Satz | `components/LegalAuditChain.vue` |
| `GroupNameForm` | Abteilung oder Mannschaft anlegen und umbenennen | ein Feld, Fehler darunter | `components/GroupNameForm.vue` |
| `OpenInvitation` | Offene Einladung in einer Liste | Adresse, Aufgabe, Frist; „Noch einmal senden“ und „Zurückziehen“ | `components/OpenInvitation.vue` |
| `PersonGroupsCard` | Mannschaften und Abteilungen einer Person | eine Zeile je Gruppe mit „Entfernen“, darunter Auswahl und „Hinzufügen“; angeboten nur für Gruppen, deren Verzeichnis man sieht; Entfernen fragt vorher | `components/PersonGroupsCard.vue` |
| `PersonDetailsCard` | Angaben zu einer Person | erst lesen, dann „Bearbeiten“ in derselben Karte | `components/PersonDetailsCard.vue` |
| `AccountDeletionCard` | Eigenes Konto löschen | sagt, was verschwindet und was beim Verein bleibt; steht etwas im Weg, ersetzt eine Liste mit dem nächsten Schritt den Knopf, mit Link nur bei passendem Recht; Löschen fragt vorher | `components/AccountDeletionCard.vue` |
| `EmailCodeForm` | Code aus der Anmelde-Mail eingeben | ein Feld und „Anmelden“; „Neuen Code schicken“ zählt nach jeder Mail eine Minute herunter; übersteht ein Neuladen; sieht ohne Konto genauso aus | `components/EmailCodeForm.vue` |
| `LastMatchCard` | Letztes Spiel auf der Startseite | Markenfläche, eigene Mannschaft steht im Ergebnis vorn; mit Auswertung führt die ganze Karte zum Spiel | `components/LastMatchCard.vue` |
| `PlayerboardMatchPicker` | Spiel einer Mannschaft wählen | Überschrift der Spielseite: Gegner und Tag groß, das Ergebnis steht daneben; Platzhalter, wenn das Spiel nicht zur Mannschaft gehört | `components/PlayerboardMatchPicker.vue` |
| `PlayerboardVeoAssignments` | Rückennummern eines Spiels dem Kader zuordnen | Nur auf der Seite des Spiels, für Trainer; zugeklappt, sobald nichts mehr offen ist | `components/PlayerboardVeoAssignments.vue` |
| `ModuleTeamChoice` | Seite eines Moduls ohne gewählte Mannschaft | „Welche Mannschaft?“ als Liste; schaltet oben um, eine einzige wird ohne Frage gewählt. Keine eigene Mannschaftswahl auf den Seiten | `components/ModuleTeamChoice.vue` |
| `PlayerboardPointEntry` | Punkte eines Trainings erfassen und lesen | Oben eine Kategorie, je Spieler eine Zeile; Speicherstand und Freigabe bleiben unten in Reichweite | `components/PlayerboardPointEntry.vue` |
| `MatchStage` | Szene eines Spiels in 3D | die Fläche mit Ladestand; darunter Abspielen, Zeit, Vollbild, Kamera, Spieler, Tempo und Schalter; Ladefehler rot, fehlende Spieler namentlich; die Szene startet angehalten | `components/MatchStage.vue` |
| `PlayerCard` | Gezeichnete Sammelkarte | füllt die Breite; bewegt sich, reagiert auf Zeiger und Lage des Handys, bei reduzierter Bewegung ein Standbild; mit `movable` verschiebt Ziehen das Foto, mit dem Finger erst mit `touchMovable`, damit die Seite scrollen kann | `components/PlayerCard.vue` |
| `CardPhotoEditor` | Foto einer Karte wählen und ausrichten | entfernt den Hintergrund auf dem Gerät; Größe und Lage über Regler, also auch mit der Tastatur; ohne Einwilligung steht der Grund statt der Auswahl da | `components/CardPhotoEditor.vue` |
| `CardDownloads` | Karte als Bild oder Video laden | der Knopf zeigt den Fortschritt; kann der Browser kein Video, steht das darunter | `components/CardDownloads.vue` |
| `PostPreview` | Beitrag, wie er erscheint | Gruppe, Bilder und genau der Text, der veröffentlicht wird | `components/PostPreview.vue` |
| `PostProgress` | Stand eines Beitrags | vier Stationen; bei einem abgelehnten Beitrag weglassen | `components/PostProgress.vue` |
| `PostSchedule` | Beitrag einplanen oder verschieben | Kanäle und Zeit zum Antippen, eigene Zeit nur auf Wunsch; Zeiten in der Zeitzone des Vereins | `components/PostSchedule.vue` |
| `PostTextForm` | Titel und Text eines Beitrags ändern | zählt die Zeichen, sagt vorher, wenn eine neue Freigabe nötig wird | `components/PostTextForm.vue` |
| `PostStarters` | Erster Schritt eines neuen Beitrags | letzte Spiele, nächste Termine, eigenes Thema; jede Wahl ist ein Link | `components/PostStarters.vue` |
| `PostComposer` | Zweiter Schritt: erzählen, Bild, schreiben lassen | alles mit einer Vorgabe liegt unter „Mehr einstellen“; Pflichtangaben ohne Vorgabe stehen offen im Formular | `components/PostComposer.vue` |
| `PlatformChoice` | Plattformen eines Beitrags wählen | gesperrte bleiben sichtbar, der Grund steht darunter | `components/PlatformChoice.vue` |
| `ReviewedImagePicker` | Vorhandenes Bild wählen | nur Bilder mit abgeschlossener Personen-Prüfung | `components/ReviewedImagePicker.vue` |
| `KpiCard` | Eine Kennzahl | optional Symbol (nicht auf dem Telefon) und Trend | `components/KpiCard.vue` |
| `UsageBar` | Verbrauch gegen eine Grenze | ohne Grenze nur der Wert | `components/UsageBar.vue` |
| `PlatformIcon` | Zeichen einer Zielplattform | Farbe der Plattform | `components/PlatformIcon.vue` |
| `.card` | Fläche für zusammengehörigen Inhalt | keine Karte in einer Karte | `assets/css/main.css` |

Symbole kommen aus `@lucide/vue`.

Ein natives `<select>` kommt in neuer Oberfläche nicht vor, weil es `Select*` gibt.

**Ein fehlender Baustein kommt zuerst in die gemeinsamen Komponenten (allgemein nützliche in `@haex-space/ui`) und in diese Tabelle und wird erst
dann verwendet.** Er entsteht nicht lokal in einer Seite.

## 5. Layouts

| Layout | Verwendung | Bereiche | Pfad |
| ------ | ---------- | -------- | ---- |
| `default` | Alle Seiten eines Vereins | Hauptleiste (auf dem Telefon unten, flach und neutral, nur der aktive Bereich in der Marke; Schloss an nicht gebuchten Modulen), Gruppenwahl und Konto oben, Bereichsmenü, Inhalt, Speichern-Knopf | `apps/web/app/layouts/default.vue` |
| `admin` | Plattformverwaltung | wie `default`, mit nur einem Bereich | `apps/web/app/layouts/admin.vue` |
| `auth` | Anmeldung und Einladung | eine zentrierte Karte | `apps/web/app/layouts/auth.vue` |

`default` und `admin` setzen auf `components/AppShell.vue` auf. Eine neue Seite bekommt ihren Platz in
`modules/areas.ts`: Bereich, Menüpunkt und bei mehreren Seiten ein Reiter, höchstens sechs Menüpunkte je Bereich. Die Inhaltsbreite legt das Layout fest,
nicht die Seite. Jede Seite muss auf dem Telefon ohne waagerechtes Scrollen bedienbar sein.

## 6. Interaktion und Rückmeldung

- **Erfolg**: der geänderte Zustand ist sichtbar; sonst ein kurzer Satz mit `role="status"` bei der Aktion.
- **Fehler einer Aktion**: ein roter Satz mit `role="alert"` bei der Aktion. Er sagt, was nicht ging und was hilft.
  Eingaben bleiben erhalten.
- **Falsche Eingabe**: roter Text direkt am Feld.
- **Hinweis**: gelber Text dort, wo die Person nach der Aktion hinsieht. Wechselt die Ansicht, steht er in der neuen.
- **Leer**: ein Satz, was hier erscheinen wird. Ein Ladefehler sieht nie wie eine leere Liste aus.
- **Löschen, Widerrufen und Verwerfen**: `confirmAction()` nennt, was verloren geht und welche Folgen das hat.
  Der Knopf trägt die Aktion als Text. Das `confirm()` des Browsers wird nicht verwendet.
- **Tastatur und Fokus**: jedes bedienbare Element zeigt `.focus-ring`.

## 7. Gebote und Verbote

- Richtig: eine Hauptaktion je Ansicht in `primary`.
- Richtig: eine Zuordnung auch dann anzeigen, wenn ihr Ziel inaktiv ist.
- Falsch: Rot für Hinweise oder Gelb für Fehler.
- Falsch: einen weiteren Grauton für Nebentext einführen.

## 8. Ausnahmen

| Ort | Was abweichen darf | Warum |
| --- | ------------------ | ----- |
| `composables/platformLabels.ts` | Feste Farben | Markenfarben fremder Plattformen |
| Markenvorschau in `components/BrandPreview.vue` und `pages/onboarding/index.vue` | Farben aus Eingaben | Zeigt die Farben des Vereins |

**Entschieden, im Code noch nicht umgesetzt.** Bestehende Stellen werden schrittweise umgestellt, neue
halten sich sofort daran:

- Die meisten Seiten nutzen feste Farbwerte statt der Rollen, besonders für Nebentext und Linien.
- Die meisten Buttons und Felder sind noch rohe Elemente.
- Viele Fehlermeldungen sind gelb statt rot.
- Mehrere Seiten nutzen ein natives `<select>`.
- Viele Stellen nutzen noch Schrift unter `text-xs` (9 bis 11 Pixel).

## 9. Prüfungen

- **Farbwerte als Literal** (`apps/web/app/colorLiterals.test.ts`): `colorLiterals.json` hält fest, wie viele jede
  Vue-Datei noch hat. Mehr lässt der Test nicht zu. Wer welche entfernt, senkt dort die Zahl.
- **Kontrast der Markenflächen** (`apps/web/app/utils/sidebarBrand.test.ts`): mindestens 4,5:1.
