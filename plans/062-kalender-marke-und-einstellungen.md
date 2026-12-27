# 062 – Kalender, Marke und Einstellungen

## Ergebnis

Der Kalender beantwortet „Was steht an?“ und lässt sich von Hand füllen. Die Marke zeigt sofort, wie der Verein damit aussieht. Die Einstellungen nennen, was offen ist, und zeigen Formulare erst, wenn jemand sie braucht.

- **Kalender `/kalender`:** eine Liste nach Tagen, ab heute. Am Computer steht daneben ein kleiner Monat zum Springen. Jeder Eintrag lässt sich öffnen. „Eintragen“ legt Spiele und Termine an.
- **Marke `/marke`:** Logo, zwei Farben, Schrift, dazu eine Vorschau, die jede Änderung zeigt. Verein, Abteilung und Mannschaft nutzen dieselbe Seite.
- **Einstellungen:** vier statt fünf Reiter: Tarif, Datenquellen, Impressum, Datenschutz.
- **Module je Gruppe** stehen bei den Regeln auf der Seite der Gruppe unter „Abteilungen“.

Damit ist der Bereich Verein vollständig überarbeitet.

Klickbarer Entwurf (nur mit Freigabe des Betreibers): <https://claude.ai/artifact/XaYpYZ6pdjjyDqGaNrjKzx>

**Nicht enthalten:** wiederkehrende Termine, Zu- und Absagen, ein Kalender-Link zum Abonnieren, Bezahlen und Rechnungen, automatisches Löschen, neue Arten von Datenquellen.

## Ausgangslage und Evidenz

Geplant auf `9adb83d` am 2026-12-27.

1. **Der Kalender lässt sich nicht füllen.** `routes/clubSchedule.ts` kennt nur Lesen und das Ausblenden von Vorschlägen. Spiele entstehen allein durch den Abgleich, Veranstaltungen zusätzlich über den Assistenten. Die Rechte `fixture.manage` und `event.manage` gibt es bereits.
2. **Der Kalender lässt sich kaum lesen.** Er ist ein Monatsraster mit sehr kleiner Schrift. Geplante Beiträge heißen alle „Beitrag geplant“ und lassen sich nicht öffnen. Zu Spielen und Terminen gibt es keine Einzelansicht; Uhrzeit und Ort fehlen.
3. **Kalender-Links bringen keine Termine.** `integrationen.vue` legt jede Quelle mit `enabledDomains: ['people']` an. Ruft jemand damit Spiele oder Termine ab, antwortet die API mit `domain_not_enabled`. Das ist ein Fehler.
4. **Die Marke zeigt keine Wirkung.** Fünf Karten stehen untereinander, das Ergebnis sieht man erst nach dem Speichern. Sechs Sperren stehen als Haken zwischen den Farben.
5. **Mannschaften haben keine Markenseite.** `PUT /v1/teams/:id/brand` und die Auflösung in der App gibt es, und Trainer haben `brand.manage`. Das Menü blendet „Marke“ für Mannschaften aus (`notForTeams`), und `useBrandPageData` speichert diese Ebene nicht.
6. **Formulare stehen vor den Inhalten.** „Integrationen“ und „Betroffenenanfragen“ beginnen mit dem Anlegen. „Recht & Datenschutz“ zeigt sechs Themen auf einer langen Seite.
7. **Technische Wörter:** Transport, Anbieterkennung, Verlustschwelle, scharfer Löschlauf, abgeleitete Medien, geerbt.

## Fachliches Modell

### Kalender

- Ein **Eintrag** ist ein Spiel (`fixtures`), ein Termin (`club_events`) oder ein geplanter Beitrag ohne Anlass.
- Gehört ein Beitrag zu einem Spiel oder Termin, steht er dort als Stand und nicht ein zweites Mal in der Liste. Er behält seine Marke am Tag der Veröffentlichung im kleinen Monat und erscheint an diesem Tag unter dem Filter „Beiträge“.
- Bei einer Abteilung oder Mannschaft stehen auch die Termine der Ebenen darüber. Spiele zeigt jede Ebene für sich und alles darunter.
- Ein Spiel ohne Datum steht unter der Liste als „Noch ohne Datum“. Ein Spiel mit Datum, aber ohne bestätigte Anstoßzeit zeigt „offen“ statt einer Uhrzeit.
- **Von Hand eingetragen** (`source_id` leer): bearbeiten, Ergebnis eintragen, absagen, löschen.
- **Aus einer Quelle:** nur ansehen. Die Seite nennt die Quelle. So überschreibt der nächste Abgleich keine Handarbeit.
- Übernimmt eine Quelle später dasselbe Spiel, ordnet der vorhandene Abgleich es dem Eintrag zu.
- **Absagen** ist der normale Weg, der Eintrag bleibt sichtbar. **Löschen** geht nur ohne Beitrag, Auswertung und andere Verweise und ist für Tippfehler gedacht.
- Ändert sich ein Spiel oder Termin mit freigegebenem Beitrag, verfällt die Freigabe schon heute durch einen Trigger. Die Seite sagt das vor dem Speichern.

### Marke

- Gruppen ohne eigene Marke sehen aus wie die Ebene darüber. Die Seite sagt das in einem Satz und bietet „Eigene Marke festlegen“ an, wenn die Ebene darüber es erlaubt.
- Die Leitung legt an einer Stelle fest, ob Gruppen darunter abweichen dürfen und was trotzdem gleich bleibt: Logo, Farben, Schrift.
- Diese drei Wahlen schreiben die vorhandenen Felder in `locked_fields`: Farben beide Farbfelder, Schrift beide Schriftfelder. Ist in einem Verein nur eines der beiden gesperrt, gilt die Gruppe in der Oberfläche als gesperrt; gespeichert wird erst bei einer Änderung. Die Homepage-Adresse gehört zu Logo.
- „Von eurer Homepage übernehmen“ sucht, zeigt Fundstücke und übernimmt sie in die Vorschau. Gültig wird alles erst mit „Speichern“.
- Der Hinweis auf schlecht lesbare Farben bleibt samt Vorschlag.

### Einstellungen

| Reiter | Inhalt | Recht wie heute |
|---|---|---|
| Tarif | Tarif, Verbrauch, Wechseln | `billing.manage` oder `organization.manage` |
| Datenquellen | Quellen mit Stand; je Quelle eine Seite | `integration.manage`, auch in der Abteilung |
| Impressum | Öffentlich ja oder nein, Ansprechperson, Anschrift, Register | `organization.manage` |
| Datenschutz | offene Anfragen mit Frist, darunter Regeln und Nachweise | `organization.manage` |

- **Datenquellen:** Die Leitung wählt, was sie übernehmen möchte (Spielplan, Termine, Mitglieder), und für wen. Daraus ergeben sich Weg und Bereich. Jeder Abruf zeigt zuerst, was sich ändern würde; erst „Übernehmen“ schreibt. Offene Fragen aus dem Abgleich stehen als Frage mit zwei Antworten da. Die Schwelle, ab der ein Abgleich abbricht, liegt unter „Mehr“ und behält ihre Voreinstellung. Veo bleibt dort sichtbar und wird weiter im PlayerBoard eingerichtet.
- **Datenschutz:** Jede Anfrage hat eine Seite mit dem nächsten Schritt für ihre Art. Aufbewahrung, Verzeichnis der Verarbeitungen, Dienstleister und Änderungsprotokoll sind eigene Seiten; in der Liste steht, ob dort etwas zu tun ist.
- **Löschen nach Frist:** Die Seite zeigt je Art Anzahl und Stichtag aus dem vorhandenen Testlauf. Erst danach lässt sich löschen, mit Bestätigung. Es bleibt ein Schritt von Hand.

## Technischer Entwurf

```text
/kalender        ──> fixtures, club_events, posts mit den Rechten der Person (RLS), wie heute
/kalender/spiel/[id], /kalender/termin/[id]
Schreiben        ──> POST /v1/organizations/:id/fixtures        PATCH, DELETE /v1/fixtures/:id
                     POST /v1/organizations/:id/club-events     PATCH, DELETE /v1/club-events/:id
```

1. **Schreiben nur über die API** mit Service Role nach `requirePermission('fixture.manage' | 'event.manage')` in der Gruppe des Eintrags, beim Verschieben in alter und neuer Gruppe. Der Browser bekommt weiter keine Schreibrechte auf die Tabellen.
2. **Idempotenz:** `POST` verlangt den Kopf `Idempotency-Key` wie der Abgleich. Zweimal Tippen legt nichts doppelt an.
3. **Einträge aus einer Quelle** lehnt die API mit `managed_by_source` ab. Die Prüfung steht in der Schreibabfrage selbst (`source_id is null`), damit ein gleichzeitiger Abgleich nicht dazwischenkommt.
4. **Audit:** Anlegen, Ändern, Absagen und Löschen stehen im Änderungsprotokoll, ohne Freitext.
5. **Termine anlegen** nutzt `createClubEvent`, die Funktion des Assistenten.
6. **Marke** bleibt bei den vorhandenen drei Schreibrouten. Neu ist nur das Speichern der Mannschaft in `useBrandPageData`.
7. **Datenquellen** senden die gewählte Art als `enabledDomains`. Vorhandene Kalender-Links, die nur „Personen“ erlauben, fragen beim Öffnen einmal, was sie liefern sollen, und speichern das über das vorhandene `PATCH`.

## Verbleib der heutigen Seiten

| Heute | Danach |
|---|---|
| `/integrationen` | leitet auf `/einstellungen/datenquellen` |
| `/einstellungen/recht` | leitet auf `/einstellungen/impressum` |
| `/datenschutz/anfragen` | leitet auf `/einstellungen/datenschutz` |
| `/einstellungen/module` | leitet auf `/struktur` |
| `/einstellungen` (Richtlinien) | unverändert, gehört zu Social Media |

Mit umziehen: die Aufgabe „Ansprechperson“ in `utils/startPage.ts`, `modul-inaktiv.vue`, `modules/frameworkNavigation.ts` und `modules/areas.ts`.

## Wiederverwendung

| Vorhanden | Verwendung |
|---|---|
| `ListRow`, `PageHeader`, `EmptyState`, `ConfirmDialog`, `Select*` | alle Listen und Seiten |
| `idsWithPost`, `scheduleOccasion.ts`, `localDateKey` | Stand des Beitrags, Tage in der Zeitzone des Vereins |
| `createClubEvent`, `mapFixtureRow`, `mapClubEventRow` | Schreiben und Antworten |
| `useBrandPageData`, `useBrandAssets`, `useBrandWebsiteAnalysis`, `usePageSaveFab` | Marke |
| `GroupRules.vue`, `useScopeModules`, `moduleToggleState` | Module auf der Seite der Gruppe |
| `IntegrationConflictList`, `IntegrationRunHistory`, `IntegrationMappingRowsEditor` | Seite einer Quelle |
| `UsageBar`, `LegalOrganizationProfileForm`, `RetentionSettingsForm`, `ProcessorAgreements`, `LegalAuditChain` | Einstellungen |

Neu und in `DESIGN.md` einzutragen: Tagesliste mit kleinem Monat, Markenvorschau.

## Umsetzung

Jeder PR ist für sich auslieferbar. Alte Adressen leiten erst um, wenn ihre Aufgabe umgezogen ist.

### PR 1 – Kalender lesen

- Tagesliste, kleiner Monat, Filter, „Vor heute“, Seite je Spiel und Termin.
- Geplante Beiträge führen zur Beitragsseite. „Beitrag schreiben“ erscheint nur mit `post.create` und aktivem Social Media, der Filter „Beiträge“ nur mit Social Media.

Prüfung: Monatswechsel und Zeitumstellung in der Zeitzone des Vereins; Ladefehler sieht nicht wie ein leerer Monat aus; schnelles Blättern zeigt nie den falschen Monat; mehr als 1000 Einträge; Tastatur und 390 px.

### PR 2 – Eintragen

- Routen zum Anlegen, Ändern, Absagen und Löschen, Formular, Ergebnis eintragen.

Prüfung: fremder Verein, fremde Abteilung und fehlendes Recht werden abgelehnt; Eintrag aus einer Quelle bleibt unverändert; doppelter Schlüssel legt einen Eintrag an; Änderung lässt eine Freigabe verfallen; der Abgleich findet ein von Hand eingetragenes Spiel wieder; Löschen mit Beitrag wird abgelehnt.

### PR 3 – Marke

- Seite mit Vorschau, drei Wahlen für Vorgaben, Mannschaftsebene.

Umsetzung: Die Homepage-Erkennung bleibt auch Abteilungen erhalten. Ungespeicherte Änderungen bleiben beim Wechsel der Gruppe stehen; beim Verlassen der Seite fragt sie nach.

Prüfung: jede Kombination aus erlaubt und gesperrt für drei Ebenen; Trainer ändert nur die eigene Mannschaft; vorhandene Einzelsperren bleiben ohne Änderung erhalten; Wechsel der Gruppe verwirft nichts ohne Rückfrage; keine fremden Farben beim Laden.

### PR 4 – Datenquellen und Module

- Liste, Seite je Quelle, geführtes Anlegen; Fehler aus Befund 3 behoben, mit einem Test, der ihn vorher zeigt.
- Module als Schalter in `GroupRules.vue`, Reiter „Module“ entfällt.

Prüfung: Kalender-Link liefert Spiele und Termine; Vorschau schreibt nichts; Abteilungsleitung sieht nur ihre Quellen; ein Modul mit geplanten Beiträgen lässt sich weiter nicht abschalten.

Abweichungen bei der Umsetzung:

- Die Antwort auf eine offene Frage wird nur gemerkt und ändert keine Daten. Die Seite bietet deshalb „So lassen“ und „Nicht mehr fragen“ an und sagt, wie man den Wert ändert. Ein Übernehmen auf Antwort wäre eine eigene Änderung der API.
- Die API speichert offene Fragen nicht mehr bei jedem Lauf neu: Eine Vorschau ergänzt nur neue, „Übernehmen“ ersetzt die offenen. Fragen zu einem inzwischen behobenen Fehler verschwinden deshalb erst mit dem nächsten Übernehmen.
- Die Schalter stehen in einer eigenen Karte „Module“ (`GroupModules.vue`) neben den Regeln, damit jede Karte ihre eigenen Fehlermeldungen behält.

### PR 5 – Tarif, Impressum und Datenschutz

- Drei Reiter, Seiten je Anfrage und Nachweis, Umleitungen.

Prüfung: jede Art von Anfrage lässt sich von Anfang bis Ende bearbeiten; Löschen ohne vorherige Ansicht ist nicht möglich; die Aufgabe auf der Startseite führt zum richtigen Feld; Impressum bleibt ohne Freigabe „nicht gefunden“.

Abweichungen bei der Umsetzung:

- Eine Anfrage lässt sich nur beim Eintragen mit einer Person verknüpfen. Ohne Verknüpfung bietet ihre Seite weder Datei noch Löschen an.
- „Aufbewahrung“ sieht erst auf Knopfdruck nach, was fällig ist. In der Übersicht steht deshalb keine Anzahl.

## Betrieb und Wiederherstellung

- **Migrationen und RLS:** keine neue exponierte Tabelle, keine neuen Rechte; `team_manager` bekommt zwei vorhandene dazu. PR 2 braucht voraussichtlich eine Spalte für den Schlüssel gegen doppeltes Anlegen, eindeutig je Verein. pgTAP prüft weiter, dass der Browser nicht schreiben darf.
- **Datenschutz:** Kalendereinträge sind für alle Mitglieder des Vereins lesbar, wie heute. Das Formular weist darauf hin.
- **Beobachtbarkeit:** abgelehnte und fehlgeschlagene Schreibvorgänge erscheinen mit Fehlercode und Kennung im Log, ohne Titel und Orte.
- **Rückweg:** Jeder PR lässt sich einzeln zurücknehmen. Von Hand angelegte Einträge bleiben lesbar.

## Offene Entscheidungen

1. **Trainer tragen Spiele und Termine ihrer Mannschaft selbst ein** (entschieden 2026-12-27, abweichend von Paket 019). Die Rolle `team_manager` bekommt `fixture.manage` und `event.manage` für die eigene Mannschaft, in Code und Datenbank; andere Mannschaften, Abteilung und Verein bleiben ihr verschlossen. Umgesetzt in PR 2.
2. **Soll Vereinsfunk fällige Daten täglich selbst löschen?** Heute passiert nichts, bis jemand klickt; Fristen laufen also leicht ab. Das wäre ein eigenes Paket, weil es unwiderruflich ist.

## Risiken

- **Abgleich und Handarbeit:** Ein von Hand eingetragenes Spiel kann doppelt entstehen, wenn Gegner oder Datum stark abweichen. Der Abgleich fragt bei Mehrdeutigkeit nach; PR 2 prüft die häufigen Fälle.
- **Gewohnte Wege:** „Integrationen“ und „Recht & Datenschutz“ heißen anders. Alte Adressen leiten um.
- **Vereinfachte Vorgaben:** Wer nur eine der beiden Farben sperren möchte, kann das in der Oberfläche nicht mehr.
