# 060 – Social Media: eine Seite je Beitrag, vom Entwurf bis zur Veröffentlichung

## Ergebnis

Ein Beitrag hat eine Seite. Dort steht, wie er aussieht, wo er gerade ist und was als Nächstes zu tun ist. Der ganze Weg geht dort zu Ende: schreiben, freigeben, einplanen, veröffentlichen.

- **Beitragsseite `/beitraege/[id]`:** Vorschau mit Bild und Text je Kanal, Stand, nächster Schritt, Verlauf mit Begründungen.
- **Beitragsliste:** Titel, Bild und ein Satz zum Stand statt Statuscodes. Was die Person selbst tun muss, steht oben.
- **Einplanen:** Kanäle und Zeit wählen, Zeit ändern, Planung aufheben, sofort veröffentlichen. Zur gewählten Zeit erscheint der Beitrag von selbst.
- **Erstellen:** erst der Anlass, dann ein paar Sätze, dann der Vorschlag auf der Beitragsseite. Der Text lässt sich dort direkt ändern.

Klickbarer Entwurf (nur mit Freigabe des Betreibers): <https://claude.ai/artifact/7eTcZhe1JT1dC6hoPupX6T>

Der Betreiber hat Social Media vor das Vereinsmanagement gezogen (2026-12-25, abweichend von 059).

**Nicht enthalten:** Assistent, Auswertung, die Einstellungsseiten (Kanäle, Bildstil, Stilprofile, Textbausteine, Richtlinien) und neue Netzwerke. Die Freigaberegeln bleiben, wie sie sind.

## Ausgangslage und Evidenz

Geplant auf `fee834e` am 2026-12-26.

1. **Nach der Freigabe endet der Weg.** Die Oberfläche hat kein Einplanen. `POST /v1/post-versions/:id/schedule` und `POST /v1/publications/:id/execute` (`apps/api/src/routes/publishing.ts`) erreicht man nur über den Assistenten.
2. **Zur geplanten Zeit passiert nichts.** Kein Workflow im Worker führt fällige Veröffentlichungen aus. `scheduled_for` wird gespeichert und nicht ausgewertet.
3. **Eine Planung lässt sich nicht aufheben.** Es gibt keine Route dafür.
4. **Nur ein Kanal je Beitrag.** `schedule_publication` verlangt den Status `approved` und setzt ihn auf `scheduled`. Ein zweiter Kanal scheitert danach mit `invalid_status`.
5. **Freigegeben wird blind.** `/freigaben` zeigt Titel und Stufe, aber weder Text noch Bild.
6. **Die Liste ist schwer zu lesen.** `/beitraege` zeigt vor jedem Eintrag „Entwurf“ und den Rohwert des Status, etwa `awaiting_approval`. Titel und Bild fehlen. Der Link nach `/freigaben` übergibt einen Beitrag, den die Seite nicht beachtet.
7. **Text lässt sich nicht von Hand ändern.** `/erstellen` zeigt den Vorschlag schreibgeschützt; möglich ist nur ein Überarbeitungswunsch an die KI. Die Seite ist ein Formular mit 541 Zeilen, über der Grenze von 500.

## Fachliches Modell

### Stand und nächster Schritt

Jeder Beitrag liegt auf einem Weg mit vier Stationen. Aus Status, Rechten und offenen Freigabestufen ergibt sich genau ein nächster Schritt.

| Station | `post_status` | Satz in der Liste | Nächster Schritt |
|---|---|---|---|
| Entwurf | `draft`, `facts_required`, `draft_ready` | Dein Entwurf | Zur Freigabe schicken, Text bearbeiten |
| Entwurf | `generating`, `render_queued`, `rendering` | Wird gerade erstellt | keiner |
| Entwurf | `changes_requested` | Änderung gewünscht, mit Begründung | Text bearbeiten |
| Freigabe | `awaiting_approval`, Person darf entscheiden | Name wartet auf deine Freigabe | Freigeben, Änderung wünschen, Ablehnen |
| Freigabe | `awaiting_approval`, sonst | Liegt bei Name zur Freigabe | keiner |
| Einplanen | `approved` | Freigegeben, aber noch nicht eingeplant | Einplanen (mit `post.publish`) |
| Erscheint | `scheduled`, `publishing` | Zeit und Kanäle | Zeit ändern, Planung aufheben |
| Erscheint | `partially_published`, `failed` | Auf Kanal nicht veröffentlicht | abhängig vom Fehler |
| Erschienen | `published` | Zeit und Kanäle | auf der Plattform ansehen |
| – | `cancelled` | Abgelehnt | keiner |

- Die Liste hat vier Gruppen: **Braucht dich**, **In Arbeit**, **Geplant**, **Veröffentlicht**. „Braucht dich“ hängt an den Rechten der Person, nicht nur am Status.
- `publications.status` `unknown` und `action_required` heißen nie „fehlgeschlagen“: Der Beitrag kann erschienen sein. Die Seite bittet dann, auf der Plattform nachzusehen, und bietet kein blindes Wiederholen an (ADR-007).
- Ein Vorschlag, der noch kein Beitrag ist (`/v1/text-workshop/drafts`), steht unter „In Arbeit“.

### Text ändern

Eine Änderung erzeugt eine neue Version (ADR-003). Medien und deren Reihenfolge gehen mit. War die alte Version freigegeben oder in Freigabe, braucht die neue eine eigene Freigabe; die Seite sagt das vor dem Speichern. Bei einem eingeplanten Beitrag muss zuerst die Planung aufgehoben werden.

### Einplanen

- Einplanen durch eine Person mit `post.publish` ist die ausdrückliche Bestätigung der Veröffentlichung. Der Worker löst zur Zeit nur aus, was so bestätigt ist. „Vollautomatisches Publizieren ohne menschliche Freigabe“ bleibt ausgeschlossen.
- Zeiten gelten in der Zeitzone des Vereins.
- „Jetzt veröffentlichen“ geht denselben Weg mit der aktuellen Zeit.

## Technischer Entwurf

```text
Beitragsseite ──> GET  /v1/posts/:id                     Version, Medien (signiert), Stufen, Verlauf, Veröffentlichungen, erlaubte Schritte
              ──> POST /v1/posts/:id/versions            Text ändern, neue Version
              ──> POST /v1/post-versions/:id/schedule    vorhanden
              ──> POST /v1/publications/:id/cancel       neu
Worker, jede Minute: fällige Veröffentlichungen ──> dieselbe Ausführung wie /execute
```

1. **Lesen über die API.** `GET /v1/posts/:id` liest mit den Rechten der Person. Erst danach signiert die API die Bilder mit der Service Role, kurzlebig und nur für Medien dieser Version. Die erlaubten Schritte berechnet der Server; die Oberfläche leitet keine Rechte ab.
2. **Liste.** `GET /v1/posts` liefert Titel, Vorschaubild, Stand und nächsten Schritt seitenweise, statt dass der Browser `posts` direkt liest.
3. **Neue Version durch eine Person.** Eine RPC nach dem Muster von `accept_text_generation_candidate`: Sperre auf dem Beitrag, Prüfung der erwarteten aktuellen Version gegen gleichzeitige Änderungen, Kopie von `post_media`, Entwertung offener Freigaben, Audit.
4. **Mehrere Kanäle.** Alle gewählten Kanäle werden in einer Transaktion eingeplant: entweder alle oder keiner. Zeit ändern und Aufheben gelten ebenfalls für alle noch nicht gestarteten Kanäle.
5. **Aufheben.** Eine RPC setzt `queued` auf `cancelled` und den Beitrag auf `approved`. Sie sperrt dieselbe Zeile wie `claim_publication_for_execution`; ist die Veröffentlichung schon gestartet, wird das Aufheben abgelehnt.
6. **Ausführen.** Die Logik aus der Route `/execute` zieht in einen Dienst um, den Route und interner Aufruf des Workers nutzen. Der Worker bekommt nur IDs. `claim_publication_for_execution` verhindert das doppelte Senden und prüft Modul, Freigabe und Version ein letztes Mal.
7. **Verspätung.** Stand der Worker still, erscheint ein Beitrag nicht Stunden später ungefragt. Ist er mehr als eine Stunde überfällig, steht er bei „Braucht dich“ mit der Frage nach einer neuen Zeit.
8. **Veröffentlichen ist abgeschaltet** (`PUBLISHING_MODE`, `publishing_enabled`): Die Seite sagt das vor dem Einplanen. Der Worker rührt fällige Einträge nicht an.

## Wiederverwendung

| Vorhanden | Verwendung |
|---|---|
| `services/decidableStages.ts` | Darf die Person entscheiden? |
| `GET /v1/post-versions/:id/approval` | Grundlage für Stufen und Verlauf |
| `schedule_publication`, `available-channels` | Einplanen |
| `claim_publication_for_execution` | Schutz vor doppeltem Senden |
| Cron-Muster in `apps/worker/src/workflows.ts` | fällige Veröffentlichungen |
| `PageHeader`, `ListRow`, `EmptyState`, `GroupLogo`, `withScope()` | Oberfläche |
| Vorschläge, Wochenplan und Mediathek von `/beitraege` | Vorschläge und Mediathek ziehen in „Beitrag erstellen“, der Wochenplan in die Gruppe „Geplant“ |

Neue gemeinsame Bausteine (Beitragsvorschau, Stand) kommen in `DESIGN.md`.

## Umsetzung

Jeder PR ist für sich auslieferbar.

### PR 1 – Beitragsseite und Freigeben mit Vorschau

- `GET /v1/posts/:id` und `/beitraege/[id]` mit Vorschau, Stand, Entscheidung und Verlauf.
- Aufgaben auf der Startseite und Links der Liste führen dorthin. `/freigaben` behält die Übersicht samt festhängenden Freigaben, entschieden wird auf der Beitragsseite.

Prüfung: Eine Person ohne Zugriff auf die Gruppe bekommt weder Beitrag noch Bildadresse; eine zugeteilte Prüferin bekommt beides. Vitest für Stand und Schritt je Status und Recht. Playwright: Freigeben, Änderung wünschen und Ablehnen, Desktop und 390 px.

### PR 2 – Beitragsliste

- `GET /v1/posts`, vier Gruppen, ein Satz je Beitrag.
- Der Menüpunkt „Freigaben“ geht in „Braucht dich“ auf, `/freigaben` leitet um. Festhängende Freigaben stehen für Berechtigte ebenfalls dort.
- Kennzahlen ziehen nach „Auswertung“.

Prüfung: Isolationstest zwischen zwei Vereinen; jeder Wert von `post_status` landet in genau einer Gruppe; ein Ladefehler sieht nicht wie eine leere Liste aus.

### PR 3 – Einplanen und Veröffentlichen

- Einplanen, Zeit ändern, Aufheben und Sofort auf der Beitragsseite.
- Dienst für die Ausführung, Cron im Worker, Umgang mit Verspätung.
- Runbook: Veröffentlichungen anhalten und nach einem Ausfall aufräumen.

Prüfung: pgTAP für zwei Kanäle auf einmal und für Aufheben gegen gleichzeitigen Start; zwei gleichzeitige Ticks senden einmal; eine entwertete Freigabe verhindert das Senden; Ablauf mit `PUBLISHING_MODE=fake` lokal von Anfang bis Ende.

### PR 4 – Erstellen in Schritten und Text ändern

- Text ändern auf der Beitragsseite mit eigener RPC.
- `/erstellen`: Anlass aus letztem Spiel, nächsten Terminen oder frei, dann ein paar Sätze und Bild. Stilprofil, Länge und Ähnliches liegen unter „Mehr einstellen“ mit den Vorgaben der Gruppe.
- Der Vorschlag öffnet die Beitragsseite. Der Überarbeitungswunsch an die KI bleibt neben der direkten Änderung.

Umsetzung des Erstellens:

- `/erstellen` ohne Angabe fragt nach dem Anlass (`PostStarters`), mit Angabe öffnet sich das Formular (`PostComposer`). Beide Schritte haben eigene Adressen, `?neu=1` steht für ein eigenes Thema, `?weiter=1` für den angefangenen Text im Browser.
- Die Anlässe kommen aus `useStartSchedule` statt aus den Anlassvorschlägen der API. Diese galten nur 48 Stunden nach und 3 Tage vor einem Spiel und fehlten auf Vereinsebene. Gibt es schon einen Beitrag, steht es dabei. Der Endpunkt `content-suggestions` samt „Vorschlag verwerfen“ hat damit im Web keinen Aufrufer mehr.
- Ein auf der Seite angeforderter Vorschlag wird sofort übernommen und öffnet die Beitragsseite. Ein Link auf einen fertigen Vorschlag legt keinen Beitrag an, dort braucht es einen Klick.
- Beim Neuschreiben eines Beitrags zählt nur der Wunsch. Vorher legte ein Stilwechsel an dieser Stelle einen zweiten Beitrag an.
- Nicht enthalten: ein Ergebnisbild in Vereinsfarben, wie es der Entwurf zeigte.

Prüfung: pgTAP für neue Version, mitgenommene Medien, entwertete Freigabe und gleichzeitige Änderung. `erstellen.vue` liegt danach unter 500 Zeilen.

## Betrieb und Wiederherstellung

- **Migrationen und RLS:** PR 3 und PR 4 bringen neue RPCs (mehrere Kanäle, Aufheben, neue Version), keine neue Tabelle.
- **Datenschutz:** Signierte Bildadressen stehen weder in Logs noch in Workflow-Nachrichten.
- **Beobachtung:** Anzahl fälliger, gesendeter und überfälliger Veröffentlichungen je Lauf, ohne Inhalte.
- **Rückweg:** PR 1, 2 und 4 lassen sich einzeln zurücknehmen. Bei PR 3 hält `publishing_enabled` das Senden sofort an.

## Risiken

- **Echtes Veröffentlichen bleibt gesperrt**, bis das Sandbox-Gate aus 006 und ADR-007 nachgewiesen ist. Bis dahin läuft PR 3 nur im Modus `fake`.
- **Altbestand:** Einträge, deren Zeit schon vorbei ist, dürfen mit dem ersten Lauf nicht gesendet werden. Die Regel zur Verspätung fängt das ab und braucht einen eigenen Test.

## Entscheidungen des Betreibers

- **Entschieden (2026-12-26):** Ein freigegebener und eingeplanter Beitrag erscheint zur gewählten Zeit von selbst.
- **Offen:** Ob mit KI geschriebene Texte gekennzeichnet werden. Die Frage steht seit ADR-010 aus und ist eine Voraussetzung für den echten Betrieb. Das ist eine Rechtsfrage und blockiert keinen der vier PRs. Ein Hinweis auf der Beitragsseite lässt sich nachrüsten.

## Umsetzung: Ergebnis und Abweichungen (PR 1, 2026-12-26)

- **`GET /v1/posts/:id`** (`services/postDetail.ts`) liest mit den Rechten der Person. Der Service-Client kommt erst danach dazu und signiert nur fertige Ableitungen der aktuellen Fassung.
- **Entscheiden** geht nur noch auf der Beitragsseite. `/freigaben` ist eine Liste, die dorthin führt; Aufgaben auf der Startseite und der Assistent verlinken den Beitrag direkt. Wer zurückgibt oder ablehnt, muss einen Grund nennen.
- **Eine Vorschau statt einer je Kanal:** Bild und Text sind auf allen Kanälen gleich, nur die Anordnung wäre anders.
- **Die Vorschau zeigt nur `caption`**, weil auch nur dieser Text veröffentlicht wird. Hashtags und Handlungsaufruf liegen in eigenen Feldern und gehen beim Veröffentlichen nicht mit. Das ist in PR 3 zu klären.
- **Freigegeben und eingeplant** verweist die Seite bis PR 3 auf den Assistenten und sagt, dass die Veröffentlichung von Hand geschieht.
- **Wer eingereicht hat**, steht nicht im Verlauf, weil `approval_requests` es nicht speichert.

## Umsetzung: Ergebnis und Abweichungen (PR 2, 2026-12-26)

- **`GET /v1/posts`** liefert mit `view=open` alle offenen Beiträge und mit `view=done` die abgeschlossenen in Seiten zu 20. Offene kommen vollständig, weil ihre Gruppe erst aus den Rechten der Person folgt. Liste und Beitragsseite nutzen denselben Lesepfad (`services/postStates.ts`).
- **Die vierte Gruppe heißt „Abgeschlossen“** statt „Veröffentlicht“, weil auch abgelehnte Beiträge darin stehen.
- **`/freigaben` leitet auf `/beitraege` um.** Eine festhängende Freigabe startet die Leitung auf der Seite des Beitrags neu. `GET /v1/approval-requests/stalled` bleibt bestehen, die Oberfläche nutzt es nicht mehr.
- **Löschen** eines Entwurfs geht auf der Seite des Beitrags; angefangene Texte ohne Beitrag lassen sich in der Liste löschen.
- **Vorschläge und Bilder** stehen unter dem Formular von „Beitrag erstellen“, solange nichts begonnen ist. Gezeigt werden nur Bilder mit abgeschlossener Personen-Prüfung, weil sich nur diese verwenden lassen. PR 4 stellt den Anlass an den Anfang.
- **Neustart ohne nötige Prüfung:** Verlangt keine Richtlinie mehr eine Prüfung, ist der Beitrag nach dem Neustart freigegeben, wie beim ersten Einreichen (Migration 2026122601, vom Betreiber entschieden). Vorher blieb er ohne Prüfstufe in „Wartet auf Freigabe“ stehen. Verlangt eine Richtlinie weiter eine Prüfung und hat sich der Beitrag seit den vorhandenen Entscheidungen geändert, geht er stattdessen zurück und braucht eine neue Einreichung.

## Umsetzung: Ergebnis und Abweichungen (PR 3, 2026-12-26)

- **Drei RPCs für alle Kanäle zusammen** (Migration 2026122602): `schedule_post_publications`, `reschedule_post_publications`, `cancel_post_publications`. Sie setzen auf `schedule_publication` auf, das der Assistent weiter für einen Kanal nutzt. Statt `POST /v1/publications/:id/cancel` gibt es deshalb `POST /v1/posts/:id/unschedule`.
- **Der Stand des Beitrags folgt aus allen Kanälen** (`settle_post_publications`): „erschienen“ erst, wenn kein Kanal mehr aussteht, „nicht überall erschienen“, wenn einer scheitert.
- **Gescheiterte Kanäle** lassen sich mit einer neuen Zeit erneut versuchen oder aufgeben. Ohne diesen Schritt bliebe der Beitrag für immer bei „Braucht dich“. Unklare Ergebnisse bleiben davon ausgenommen (ADR-007).
- **Start gegen Verschieben:** `claim_publication_for_execution` prüft die Zeit unter derselben Sperre noch einmal. Verliert ein Beitrag die Freigabe, nachdem er auf einem Kanal erschienen ist, geht er nicht mehr zurück.
- **Interner Aufruf:** `POST /v1/internal/publications/:id/execute` mit gemeinsamem Schlüssel. Ohne `INTERNAL_API_TOKEN` ist das Einplanen auf der Beitragsseite gesperrt, weil nichts erscheinen würde. Beim Ausrollen setzen (Runbook `docs/operations/publishing.md`).
- **„Jetzt veröffentlichen“** plant mit der aktuellen Zeit ein; der Beitrag erscheint mit dem nächsten Takt.
- **Beitrag ohne Bild:** Instagram ist dann nicht wählbar.
- **Hashtags und Handlungsaufruf** gehen weiterhin nicht mit. Vorschau und Freigabe zeigen genau den Text, der erscheint. Wer sie im Text haben will, braucht das Bearbeiten aus PR 4; dort gehören sie in den Text.

## Umsetzung: Ergebnis und Abweichungen (PR 4, 2026-12-26)

- **Aufgeteilt:** Dieser PR bringt das Ändern des Textes und das Einreichen auf der Beitragsseite. Das Erstellen in Schritten folgt als eigener PR; bis dahin bleibt `erstellen.vue` knapp über 500 Zeilen.
- **`change_post_text`** (Migration 2026122603) legt eine neue Fassung an und nimmt Bilder, Reihenfolge und Fakten mit. Offene und erteilte Freigaben verfallen, der Beitrag ist wieder ein Entwurf. Wer nur seinen eigenen Beitrag schreiben darf (`post.create`), kann ihn ändern, alle anderen brauchen `post.edit`. Eingeplante Beiträge ändert man erst nach „Planung aufheben“.
- **Schutz Minderjähriger:** Ändert eine erwachsene Person den Text einer minderjährigen, bleibt die Prüfung durch eine erwachsene Person erhalten. Sie gilt, sobald eine Fassung des Beitrags von einer minderjährigen Person stammt (`authz.has_minor_author`).
- **Gleichzeitige Änderung:** Gespeichert wird nur auf Grundlage der angezeigten Fassung. Sonst zeigt die Seite die neue Fassung, und das Getippte bleibt stehen.
- **Einreichen** geschieht auf der Beitragsseite. „Übernehmen“ in der Textwerkstatt öffnet den Beitrag, statt ihn ungesehen einzureichen.
- **„Mit KI neu schreiben“** gibt es nur, solange keine Person den Text geändert hat. Auch ein Vorschlag aus einem alten Fenster ersetzt sie nicht.
- **Hashtags** stehen ab jetzt im Text, den die KI vorschlägt, soweit die Länge reicht. Damit erscheinen sie auch. Bestehende Entwürfe bleiben unverändert. Der Handlungsaufruf bleibt ein eigenes Feld und erscheint nicht.
- **Verfasser einer Fassung** ist, wer sie zuletzt geändert hat, wie schon beim Übernehmen eines Vorschlags. Danach richten sich Selbstfreigabe und Vertrauensstufe; nur der Schutz Minderjähriger schaut auf alle Fassungen.
- **Zu lange Texte** sperren den Kanal schon beim Einplanen, zum Beispiel über 2.200 Zeichen auf Instagram.
- **Offen:** Die Richtlinie `requiredHashtags` wirkt sich weiterhin nicht auf den Text aus.
