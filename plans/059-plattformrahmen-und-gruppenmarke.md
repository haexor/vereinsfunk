# 059 – Plattformrahmen: Bereiche, Startseite und Marke ohne Aufblitzen

## Ergebnis

Vereinsfunk wird eine Plattform mit buchbaren Modulen auf dem Vereinsmanagement als Grundlage (Betreiberentscheidung 2026-12-25). Dieses Paket baut den neuen Rahmen, nicht die Module:

- **Bereiche:** Eine Hauptleiste wechselt zwischen Start, Verein und den Modulen, auf dem Handy sitzt sie unten. Daneben steht nur das Menü des aktiven Bereichs, höchstens sechs Einträge.
- **Marke der Gruppe:** Farbe und Logo folgen der gewählten Gruppe (Verein, Abteilung oder Mannschaft). Beim Seitenwechsel, beim Gruppenwechsel und beim Neuladen ist nie kurz die Standardfarbe zu sehen.
- **Start:** Eine Aufgabenliste über alle Gruppen und Module der Person.
- **Nicht gebuchte Module** erscheinen für die Vereinsleitung als Angebot.

Klickbarer Entwurf (nur mit Freigabe des Betreibers): <https://claude.ai/artifact/P4TgGKYY4uS247NygMtrtN>

**Nicht enthalten:** Umbau der Seiteninhalte, das Modul Matchspace, Bezahlung. Reihenfolge der Folgepakete: Vereinsmanagement, Social Media (beginnend mit erstellen, freigeben, planen), PlayerBoard, Matchspace, Abo und Buchung.

## Ausgangslage und Evidenz

Geplant auf `05d4110` am 2026-12-25.

### Navigation

Mit allen Rechten zeigt die Seitenleiste auf Vereinsebene bis zu 31 Einträge in fünf Gruppen (`modules/registry.ts`, `modules/frameworkNavigation.ts`, `useShellNavigation.ts`). Der Modulrahmen aus 051 (Tarif, Auswahl je Ebene, Durchsetzung in der API) trägt weiter und bleibt unverändert.

### Warum die Standardfarbe aufblitzt

1. **Jede Seite löst ein Neuladen aus.** `useScope()` weist `active.value` bei jedem Aufruf ein neues, inhaltsgleiches Objekt zu. Der Watcher in `useScopeBrand.ts` beobachtet eine Funktion, die ein neues Array liefert, und läuft deshalb auch bei gleichen Werten. Nachgestellt mit dem Vue des Projekts: drei gleiche Zuweisungen ergeben drei Läufe, mit einzelnen Quellen keinen.
2. **Jeder Lauf setzt zuerst zurück.** Vor dem Laden stehen `brand` auf der Standardfarbe und `logoUrl` auf leer.
3. **Das Laden ist eine Kette.** Vereinsmarke, Abteilungsmarke, Assets und signierte Logo-Adresse werden nacheinander geholt.
4. **Beim Neuladen fehlt die Marke ganz.** Der Server rendert nur den Platzhalter der `AppShell`, die Sitzung gibt es erst im Browser.

Dabei gefunden:

- **Die Marke der Mannschaft fehlt.** `team_brand_profiles` lässt sich pflegen, `useScopeBrand` liest sie nie.
- **Sperren wirken in der Leiste nicht.** `useScopeBrand` mischt Verein und Abteilung selbst, ohne `lockedFields` und `allowDepartmentOverrides`. `resolveBrand` (`packages/domain/src/brand.ts`) kann beides.

## Fachliches Modell

### Marke

- Die aktive Gruppe bestimmt Farbe und Logo. Nicht gesetzte Werte erbt sie von der Ebene darüber, Sperren gelten wie beim Rendern der Beiträge (`resolveBrand`).
- Eine Gruppe wählt Hauptfarbe, Akzentfarbe und Logo. Schriften, Flächen und Texte der Oberfläche bleiben überall gleich.
- **Lesbarkeit geht vor:** Die Textfarbe auf Markenflächen wird berechnet. Ist die Hauptfarbe für weiße Schrift zu hell, nutzen Knöpfe und Auswahl die Textfarbe `ink` statt der Hauptfarbe. Die Leiste zeigt die Marke trotzdem.
- **Rot, Gelb und Grün für Zustände sind nie Markenfarben.** Ein roter Verein ändert nichts daran, wie ein Fehler aussieht.
- Fremde Gruppen in einer Liste zeigen ihr eigenes Logo, damit klar ist, wozu ein Eintrag gehört. Wer ihn öffnet, wechselt in diese Gruppe.
- Anmeldung und Plattformverwaltung behalten die Produktmarke.

### Bereiche und Verbleib der heutigen Seiten

Die Adressen bleiben, damit keine Lesezeichen sterben. „Unterseite“ heißt: Reiter innerhalb des Menüpunkts. Die Rechte je Seite bleiben, wie sie sind; ein Menüpunkt erscheint, wenn mindestens eine seiner Seiten erlaubt ist, und führt auf die erste erlaubte.

| Bereich | Menüpunkt | Seiten |
|---|---|---|
| Start | – | `/` |
| Verein | Kalender | `/kalender` |
| | Mitglieder | `/mitglieder`, `/verzeichnis` (mit `/personen/[id]`), `/struktur` |
| | Einwilligungen | `/einwilligungen` |
| | Marke | `/marke` |
| | Einstellungen | `/einstellungen/module`, `/einstellungen/tarif`, `/integrationen`, `/einstellungen/recht`, `/datenschutz/anfragen` |
| Social Media | Beiträge | `/beitraege`, `/freigaben`, `/erstellen` |
| | Assistent | `/assistent` |
| | Auswertung | `/auswertung` |
| | Einstellungen | `/kanaele`, `/bildstil`, `/bildkomposition`, `/stilprofile`, `/textbausteine`, `/einstellungen` |
| PlayerBoard | Übersicht, Trainings, Rangliste, Kader | wie heute |
| | Spiele | `/playerboard/spiele`, `/playerboard/analytics` |
| | Einstellungen | `/playerboard/kategorien`, `/playerboard/veo`, `/playerboard/einstellungen` |

`/einstellungen` gehört zu Social Media, `/einstellungen/tarif` zum Verein: Die Zuordnung nimmt den genauesten Treffer.

`/profil` erreicht man über das Profilbild. `/modul-inaktiv` wird zur Angebotsseite (PR 5).

## Technischer Entwurf der Marke

```text
Server:   Cookie vf-brand ──> CSS-Variablen an <html>          (erstes Bild in Vereinsfarbe)
Browser:  Sitzung ──> Marken aller eigenen Gruppen, parallel   (einmal je Sitzung)
          Gruppe  ──> resolveBrand() aus dem Speicher          (ohne Netz, im selben Bild)
          Speichern auf /marke ──> neu laden, alte Marke bleibt stehen, bis die neue da ist
```

1. **Einmal laden.** `useBrands()` holt für die Vereine der Person `organization_brand_profiles`, `department_brand_profiles`, `team_brand_profiles` und die Logo-Zeilen aus `brand_assets` parallel. Alle drei Markentabellen sind für jedes Vereinsmitglied lesbar (`2026080702_brand_assets_and_fonts.sql`), eine Migration ist nicht nötig.
2. **Auflösen statt nachladen.** Die aktive Marke ist ein `computed` aus Gruppe und Speicher. Es gibt keinen Zwischenzustand mit Standardfarbe.
3. **CSS-Variablen an `<html>`.** `--brand`, `--on-brand`, `--brand-accent`, `--on-brand-accent`, `--brand-strong` (Knöpfe, Auswahl) und `--brand-tint` (ruhige Fläche). Die Rolle `primary` in `main.css` zeigt auf `--brand-strong`; Bausteine aus `@haex-space/ui` übernehmen die Marke damit ohne eigene Änderung.
4. **Cookie für das erste Bild.** `vf-brand` enthält nur Haupt- und Akzentfarbe der letzten Gruppe. Der Server schreibt daraus die Variablen, der Platzhalter der `AppShell` zeigt die Leiste schon in dieser Farbe. Der Wert kommt aus dem Browser: Er wird mit Zod gegen `#rrggbb` geprüft, bevor er in ein `style` gelangt, sonst gilt die Standardfarbe. Abmelden löscht ihn.
5. **Logo.** Signierte Adressen laufen nach zehn Minuten ab und sind jedes Mal andere, der Browser lädt das Bild also immer neu. Stattdessen wird die Datei einmal geladen, unter ihrem Speicherpfad im Cache des Browsers abgelegt und als Objekt-Adresse gezeigt. Reihenfolge: aktive Gruppe zuerst, die übrigen im Leerlauf. Bis zum allerersten Laden auf einem Gerät stehen die Initialen in gleicher Größe an der Stelle. Abmelden leert den Cache.
6. **Ausfall.** Lässt sich die Marke nicht laden, bleibt die Farbe aus dem Cookie, sonst die Standardfarbe. Die Anmeldung scheitert daran nicht.

Beim ersten Besuch auf einem Gerät gibt es kein Cookie. Der Platzhalter bleibt dann neutral, und die Leiste erscheint erst, wenn die Marke geladen oder ihr Laden gescheitert ist.

## Wiederverwendung

| Vorhanden | Verwendung |
|---|---|
| `resolveBrand`, `contrastRatio` (`packages/domain`) | Vererbung, Sperren, Lesbarkeit |
| `deriveSidebarPalette` (`utils/sidebarBrand.ts`) | erweitern um `--brand-strong` und `--brand-tint`; auch die öffentliche Mannschaftsseite nutzt sie |
| `resolveSidebarLogoAsset` (`utils/sidebarLogo.ts`) | um die Mannschaftsebene erweitern |
| Zeilenschemas in `utils/brandPageRows.ts` | Prüfung an der Supabase-Grenze |
| `useBrandRevision` | Signal nach dem Speichern |
| `AppShell`, `SidebarScopeSwitcher`, `usePageSaveFab` | umbauen, nicht verdoppeln |
| `appModuleRegistry`, `frameworkNavigation`, `useScopeModules` | Rechte und Modulsichtbarkeit bleiben, nur die Gruppierung ändert sich |
| `ShadcnButton`, `UiInput` (`@haex-space/ui`), `Select*` | Bausteine neuer Oberfläche |

Entfällt: `useScopeBrand` und `sidebarClassesFor`.

## Umsetzung

Jeder PR ist für sich auslieferbar.

### PR 1 – Marke ohne Aufblitzen, noch in der heutigen Oberfläche

- `useScope()` weist nur zu, wenn sich die Auswahl inhaltlich ändert.
- `useBrands()`, Cookie `vf-brand`, CSS-Variablen und Logo-Cache wie oben; `layouts/default.vue` und Platzhalter der `AppShell` umstellen.
- Marke der Mannschaft und Sperren wirken in der Leiste.

Prüfung: Vitest für gleiche Auswahl ohne Neuladen, Mannschaftsmarke, Sperren, ungültiges Cookie, Ladefehler und Abmelden. Playwright zeichnet die Farbe der Leiste in jedem Bild auf, bei Seitenwechsel, Gruppenwechsel und Neuladen mit verzögertem Netz: Es darf nur die alte und die neue Gruppenfarbe vorkommen.

### PR 2 – Gestaltungsregeln und gemeinsame Bausteine

- `DESIGN.md`: Markenrollen, Regel für zu helle Farben, neue Layoutbereiche. `forest` bleibt Produktfarbe, die Hauptaktion hängt künftig an `primary`.
- Fehlende Bausteine in `components/` ergänzen und dort eintragen: Seitenkopf, Listenzeile, Leerzustand, Gruppenlogo, Unterseiten-Reiter.
- Prüfung gegen neue Farbwerte als Literal; vorhandene Stellen stehen auf einer Ausnahmeliste, die nur schrumpfen darf.

Prüfung: Kontrast mindestens 4,5:1 für Text auf Markenflächen, getestet mit dunkler, heller, roter und fast weißer Hauptfarbe.

### PR 3 – Hauptleiste und Bereichsmenüs

- `modules/areas.ts`: Bereiche, Menüpunkte und Unterseiten nach der Tabelle oben, gefiltert mit den vorhandenen Rechten.
- `AppShell` mit Hauptleiste, Bereichsmenü und unterer Leiste auf dem Handy; Gruppenwahl oben. `admin.vue` nutzt dieselbe Shell und behält seine Einträge.
- Seiteninhalte bleiben unverändert.

Prüfung: Vitest, dass jede heutige Navigationsadresse in genau einem Bereich liegt, und für die Rollen aus 056. Playwright mit Vereinsinhaberin, Trainer und Spielerin, je Desktop und 390 px Breite, ohne waagerechtes Scrollen und vollständig mit der Tastatur.

### PR 4 – Startseite

- „Meine Aufgaben“ aus Daten, die es gibt: offene Freigaben (`GET /v1/approval-stages/mine`) und die Einrichtungsschritte der heutigen Übersicht. Letztes Spiel und nächste Termine aus `fixtures` und Trainings.
- Jede Zeile trägt Logo und Namen ihrer Gruppe. Öffnen wechselt Gruppe und Seite zusammen.
- Kennzahlen und Wochenplan ziehen auf „Beiträge“, die PlayerBoard-Zusammenfassung auf dessen Übersicht.
- Weitere Aufgabenarten (Punkte eintragen, ablaufende Einwilligungen) kommen mit dem jeweiligen Modulpaket.

Prüfung: eine Person in zwei Mannschaften mit verschiedenen Marken sieht beide Aufgaben; ohne Rechte in einer Gruppe erscheint deren Aufgabe nicht; ein Ladefehler sieht nicht wie „keine Aufgaben“ aus.

### PR 5 – Angebot statt Sackgasse

- `/modul-inaktiv` unterscheidet: nicht im Tarif (Angebot mit Weg zum Tarif), im Verein abgewählt (wer es einschalten kann).
- Ein Schloss in der Hauptleiste sieht nur, wer den Tarif ändern darf. Alle anderen sehen nicht gebuchte Module nicht.
- Tarifseite zeigt die enthaltenen Module.

Prüfung: Vitest je Zustand und Rolle; Direktaufruf einer gesperrten Seite.

## Betrieb und Wiederherstellung

- **Migrationen und RLS:** keine Änderung. Es werden nur Daten gelesen, die die Person heute schon lesen darf.
- **Datenschutz:** `vf-brand` enthält zwei Farbwerte und keinen Bezug zu Person oder Verein. Logos liegen nur im Browser der Person und werden beim Abmelden gelöscht.
- **Rückweg:** Jeder PR lässt sich einzeln zurücknehmen, weil weder Adressen noch Daten geändert werden.
- **Beobachtung:** Fehler beim Laden der Marke gehen in die Browser-Konsole, ohne Adressen oder Tokens.

## Risiken

- **Alte Seiten in neuem Rahmen:** Rund 300 Stellen nutzen `forest` direkt und zeigen bis zu ihrem Modulpaket die Produktfarbe statt der Gruppenfarbe. PR 2 stellt nur die gemeinsamen Bausteine um.
- **Matchspace** ist noch kein Wert in `app_module` und erscheint in diesem Paket nicht. `areas.ts` leitet Module aus der Registry ab, ein drittes Modul braucht dort keinen Umbau.
- **Logo-Dateien** werden unter ihrem Pfad zwischengespeichert. In PR 1 ist zu prüfen, dass ein geändertes Logo immer einen neuen Pfad bekommt; sonst gehört ein Änderungsmerkmal in den Schlüssel.

## Annahmen

- Start zeigt Aufgaben aus **allen** Gruppen der Person, nicht nur aus der gewählten.
- Die Farbe auf Start ist die der zuletzt gewählten Gruppe.

## Umsetzung: Ergebnis und Abweichungen (PR 1, 2026-12-25)

Umgesetzt wie geplant: `useBrands()` ersetzt `useScopeBrand`, `utils/groupBrands.ts` löst die Marke über `resolveBrand` auf, `utils/logoCache.ts` hält die Logos im Browser.

Playwright hat die Farbe der Leiste in jedem Bild aufgezeichnet, mit 400 ms Verzögerung je Supabase-Anfrage und drei Gruppen mit eigener Farbe. Vorher stand nach jedem Klick rund 0,4 s die Produktfarbe da, die Mannschaft zeigte dauerhaft die Farbe ihrer Abteilung. Jetzt kommen bei Seitenwechsel, Gruppenwechsel und Neuladen nur die alte und die neue Gruppenfarbe vor. Die Aufzeichnung war ein einmaliger lokaler Lauf und ist kein Test im Repository.

Abweichungen:

- **`--brand-strong`, `--brand-tint` und die Rolle `primary`** kommen mit PR 2. In PR 1 nutzt sie nichts, und die Kontrasttests dazu stehen dort.
- **Variablen doppelt gesetzt:** Der Head-Manager schreibt sie im Browser erst nach dem Rendern. `useBrands()` setzt sie deshalb zusätzlich selbst.
- **Logo beim Laden:** Statt der Initialen steht bis dahin eine leere Kachel. Initialen heißen jetzt: Es gibt kein Logo, oder es lässt sich nicht laden.
- **Logo-Pfad im `localStorage`** (`vf-brand-logo`), damit das Logo beim Neuladen aus dem Cache kommt, bevor die Marke geladen ist. Abmelden löscht ihn.
- **Höchstens drei Sekunden Warten:** Lädt die Marke beim ersten Besuch länger, erscheint die Leiste zunächst in der Produktfarbe, statt die ganze App aufzuhalten.

Zum Risiko „Logo-Dateien“: Die Upload-Route der API bildet den Pfad aus dem Hash des Inhalts, ein geändertes Logo bekommt also einen neuen Pfad.

Nachgezogen: `loadResolvedBrandColors` (`apps/api/src/services/brandResolution.ts`) ignorierte die Farben einer Mannschaft, solange ihre Abteilung kein Markenprofil hatte. Es folgt jetzt derselben Regel wie `/marke`, die Speicherroute und die Leiste.

## Umsetzung: Ergebnis und Abweichungen (PR 2, 2026-12-25)

- **`primary` folgt der Gruppe.** Hauptknöpfe, gefüllte und umrandete Auswahl, Häkchen und Regler sind umgestellt, nicht nur die gemeinsamen Bausteine: Sonst stünden grüne und farbige Knöpfe nebeneinander. Links, Symbole und Diagramme behalten `forest`.
- **Bausteine:** `PageHeader` (26 Seiten), `EmptyState` und `GroupLogo`.
- **Verschoben:** Unterseiten-Reiter nach PR 3 und Listenzeile nach PR 4, wo sie zuerst gebraucht werden. Seitenköpfe mit einer Aktion neben dem Titel folgen mit den Modulpaketen.
- **`--brand-tint` entfällt**, `primary/10` leistet dasselbe.
- **Lesbarkeit:** Bei mittelhellen Farben reicht weder Weiß noch `ink` für 4,5:1. Die Schrift auf der Markenfläche ist dann schwarz. Das gilt auch für die öffentliche Mannschaftsseite.

## Umsetzung: Ergebnis und Abweichungen (PR 3, 2026-12-25)

- **Gliederung:** `modules/areas.ts` ordnet die Seiten, die Rechteprüfung in `useShellNavigation()` ist unverändert. Ein Test hält fest, dass jede Navigationsadresse in genau einem Menüpunkt liegt.
- **Reiter** (`PageTabs`) stehen nur auf den Unterseiten selbst. Detailseiten und `/erstellen` haben ihren eigenen Rückweg.
- **Bereichsmenü** entfällt, wenn es nur einen Eintrag hätte, zum Beispiel bei einer Spielerin im Bereich Verein.
- **Gruppenwahl** ist eine Liste über alle Vereine der Person statt zweier Felder.
- **„Beitrag erstellen“** steht nicht mehr in der Leiste, sondern auf Start und Beiträge.
- **Umbenannt:** Die Reiter `/einstellungen` und `/playerboard/einstellungen` heißen „Richtlinien“ und „Allgemein“, weil sie unter dem Menüpunkt „Einstellungen“ liegen.
- **Plattformverwaltung** hat einen Bereich mit ihren sieben Einträgen als Menü, auf dem Telefon ohne untere Leiste.
- **`UsageBar`** bricht auf dem Telefon um; `/struktur` lief dort über den Rand.

Geprüft mit Playwright auf ausgewählten Seiten als Inhaberin, Trainer, Spielerin und Plattform-Admin, je Desktop und 390 px: kein waagerechtes Scrollen. Hauptleiste, Menü, Reiter, Gruppenwahl und Konto sind mit der Tastatur bedienbar. Das war ein einmaliger lokaler Lauf.

Nachgezogen: Landete ein Plattform-Admin auf einer Vereinsadresse, auch direkt nach der Anmeldung, blieb die Verwaltung leer, weil die Umleitung das Layout während der Hydration wechselte. `auth.global.ts` lädt das Ziel in diesem Fall jetzt neu. `plugins/product-brand.client.ts` ist damit entfallen.

## Umsetzung: Ergebnis und Abweichungen (PR 4, 2026-12-25)

- **„Meine Aufgaben“** sammelt offene Freigaben und Einrichtungsschritte aus allen Vereinen der Person, überfällige zuerst. Bei mehreren Vereinen steht der Vereinsname dabei. Fällt eine Quelle aus, bleiben die übrigen Aufgaben stehen und ein Hinweis nennt die Lücke.
- **`GET /v1/approval-stages/mine`** liefert zusätzlich Titel, Abteilung und Mannschaft des Beitrags, gelesen mit den Rechten der Person. Die Route nennt nur noch Stufen, die die Person selbst noch entscheiden kann und deren Gruppe Social Media nutzt (`services/decidableStages.ts`, Gegenstück zu `authz.can_decide_stage`).
- **Links mit Gruppe:** `withScope()` hängt Verein und Bereich an die Adresse, `middleware/groupLink.global.ts` wählt sie aus. So stimmt die Gruppe auch in einem neuen Tab.
- **`/freigaben`** nennt jetzt den Beitrag. Inhalt und Bild fehlen dort weiterhin und gehören ins Social-Media-Paket.
- **Letztes Spiel und nächste Termine** gelten für die gewählte Gruppe. Termine kommen aus `fixtures` und `club_events`. Spiele ohne bekanntes Heimrecht fehlen als letztes Spiel, weil offen ist, welches Ergebnis das eigene ist. „Spiel öffnen“ erscheint nur mit einer Veo-Auswertung. Trainings fehlen, weil `playerboard_trainings` nur im Nachhinein erfasst wird und kein Datum in der Zukunft zulässt.
- **Startgruppe:** Ohne Rolle im Verein beginnt die Person in ihrer eigenen Abteilung oder Mannschaft. Eine gemerkte Auswahl bleibt.
- **Umgezogen nach „Beiträge“:** Kennzahlen, Vorschläge und Wochenplan. Die kompakte PlayerBoard-Zusammenfassung ist entfallen, seine Übersicht zeigt sie ohnehin.
- **Entfallen auf der Startseite:** die Liste „Aktuelle Beiträge“ und der Hinweis, dass Social Media nicht aktiviert ist. Angebote für Module kommen mit PR 5.

Geprüft mit Playwright als Vereinsmitarbeiterin, Trainer in zwei Vereinen und Spielerin, je Desktop und 390 px: Öffnen einer Aufgabe wechselt Gruppe, Seite und Marke; eine Person ohne Freigaberecht sieht keine Aufgabe; ein Ladefehler erscheint als Fehler. Das war ein einmaliger lokaler Lauf.

Nachgezogen:

- **Einrichtungsaufgaben** blieben offen, obwohl sie erledigt schienen. Ein hochgeladenes Logo war nirgends als Logo der Gruppe eingetragen; jetzt gilt das erste sofort. Speichern der Vereinsmarke schließt den Schritt `branding` ab, auch ohne Logo. Die verantwortliche Person steht in `/einstellungen/recht` oben, mit Hinweis, solange niemand benannt ist.
- **Kontrast auf `/marke`:** Die bisherigen Werte prüften `textColor` und `onPrimaryColor`, die niemand ändern kann und die App nicht verwendet. Geprüft wird nur noch, ob weiße Schrift auf der Primärfarbe lesbar ist (`primaryReadability`), mit dem nächsten passenden dunkleren Ton zum Übernehmen.
- **Letztes Spiel:** Die Karte führt auch auf Vereins- und Abteilungsebene zur Auswertung. Ohne Veo-Auswertung gibt es weiterhin keine Seite für ein Spiel.
- **Spielauswertung:** Das Spiel lässt sich im Kopf wechseln, der offene Reiter bleibt dabei stehen.

## Umsetzung: Ergebnis und Abweichungen (PR 5, 2026-12-25)

- **`/modul-inaktiv`** unterscheidet drei Fälle (`modules/moduleOffer.ts`): nicht im Tarif, auf einer Ebene abgeschaltet, keine Aufgabe im Modul. Wer den Tarif ändern darf, sieht die Tarife mit dem Modul und den Weg zur Tarifseite. Alle anderen erfahren, wer den Tarif ändern kann. Bei einem abgeschalteten Modul nennt die Seite die Ebene und wer es dort einschaltet.
- **Schloss in der Hauptleiste** nur mit `billing.manage` im Verein, auch ohne eigene Rolle im Modul. Ein abgeschaltetes, aber gebuchtes Modul bekommt keins: Dafür gibt es die Seite „Module“.
- **Tarifseite** zeigt die Module des eigenen Tarifs und im Vergleich. Nach einem Wechsel lädt sie die Modulauswahl neu, sonst blieben Schloss und Bereiche auf dem alten Stand. Verhindern eingeplante Veröffentlichungen den Wechsel, steht das jetzt dort.
- **Noch ohne Wirkung mit den ausgelieferten Tarifen:** Alle drei enthalten beide Module. Das Schloss erscheint, sobald die Plattformverwaltung ein Modul aus einem Tarif nimmt.

Geprüft mit Playwright als Vereinsinhaber und Trainer, Desktop und 390 px: Angebot, Tarifwechsel, Wegfall des Schlosses, Direktaufruf einer gesperrten Seite. Das war ein einmaliger lokaler Lauf.
