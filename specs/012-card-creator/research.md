# Research

## Zeichnen der Karte

- **Entscheidung**: reine Funktion, die ein SVG als Text liefert; PNG im Browser über Canvas.
- **Gründe**: eine Quelle für Vorschau und Download; später in Remotion nutzbar.
- **Folge**: Schrift, Foto, Wappen und Rahmen müssen vor dem Umwandeln als Data-URL im SVG stehen, sonst fehlen sie im PNG. Texte aus Eingaben werden XML-escaped; hochgeladene SVG werden nicht angenommen.
- **Verworfen**: Rendern im Worker (Wartezeit je Vorschau); Canvas-Code des Studios (feste FC-27-Positionen).

## Freistellen

- **Entscheidung**: `onnxruntime-web` mit MODNet, lokal im Browser.
- **Modell**: `model.onnx` aus `Xenova/modnet`, 25,9 MB, SHA-256 `07c308cf0fc7e6e8b2065a12ed7fc07e1de8febb7dc7839d7b7f15dd66584df9` (Datei des Studios). Wird beim Image-Bau mit fester Revision geladen und gegen den Hash geprüft, nicht ins Git gelegt. Es wird erst beim ersten Freistellen geladen.
- **Verworfen**: fremder Dienst (Kinderfotos verlassen den Verein); Freistellen im Worker (zusätzliche Warteschlange ohne Nutzen).

## Foto-Upload

- **Entscheidung**: Der Browser verkleinert auf höchstens 2048 px und schickt Original und Freistellung als Multipart an die API; `sharp` prüft, entfernt Metadaten und kodiert neu.
- **Gründe**: unter der 8-MiB-Grenze der API; kein halbfertiger Zustand wie bei signierten Uploads.
- **Speicherkontingent**: Kartenfotos zählen in der ersten Version nicht gegen das Speicherlimit des Tarifs. Je Person werden höchstens fünf Fotos gehalten.

## Zugriff

- **Entscheidung**: Die neuen Tabellen haben RLS ohne Policy und keine Rechte für `authenticated`; nur die API liest und schreibt nach `requirePermission`.
- **Gründe**: "Spieler sehen nur die neueste Version ohne Entwurf" ist eine Spaltenregel, die RLS nicht sauber ausdrückt. Dasselbe Muster wie bei den privaten Fotobuckets.
- **Verworfen**: Lese-Policies je Tabelle; sie wären eine zweite Quelle für dieselbe Regel.

## Wer zur Mannschaft gehört

- **Entscheidung**: wer der Mannschaft unter "Mitglieder" zugeordnet und nicht ausgetreten ist (`directory_person_assignments`, specs/010). Dieselbe Regel wie im PlayerBoard-Kader.
- **Folge**: Auch Trainer und Betreuer brauchen für ihre Karte diese Zuordnung; eine Aufgabe in der Mannschaft allein genügt nicht. Wer in zwei Mannschaften ist, hat in jeder eigene Karten. Endet die Zuordnung oder tritt jemand aus, bleiben die Karten gespeichert, sind aber für Spieler nicht sichtbar und nicht mehr änderbar.
- **Verworfen**: zusätzlich Konten mit Aufgabe in der Mannschaft; das wäre eine zweite Regel neben specs/010.
- **Verworfen**: `playerboard_players` als Kader. Der Card Creator soll ohne PlayerBoard funktionieren.

## Widerruf und Löschung

- **Entscheidung**: Jede Auslieferung prüft die Einwilligung; zusätzlich löschen Widerruf und Personenlöschung die Fotodateien.
- **Gründe**: Die Prüfung beim Lesen deckt auch Ablauf und eingeschränkten Umfang ab, die Löschung erfüllt FR-011.
- **Folge**: Läuft eine Einwilligung nur ab, bleiben die Dateien bis zur Löschung der Person liegen, werden aber nicht gezeigt.

## Import

- **Entscheidung**: Der Browser liest die JSON-Datei, prüft sie mit Zod und legt je zugeordneter Person Foto und Entwurf über die normalen Endpunkte an, mit `source: "studio_import"` im Audit.
- **Gründe**: keine große Datei und keine fremden Bilder auf dem Server; Einwilligung und Rechte werden wie immer geprüft.
- **Felder**: `team[].title` oder `d.name`, `d.pos`, `d.rating`, `d.a0`–`d.a5`, `pics[d.photo]`. Reihenfolge der Werte im Feld: Tempo, Schuss, Passen, Dribbling, Verteidigung, Körper; im Tor: Hechten, Fangen, Abschlag, Reflexe, Tempo, Stellungsspiel. Nur `data:`-URLs werden als Foto akzeptiert.

## Vorschlag für den Gesamtwert

Gewichte in Prozent je Positionsgruppe, übernommen aus dem Studio:

| Gruppe | Positionen | Gewichte |
|---|---|---|
| Tor | TW | 22, 18, 10, 25, 5, 20 |
| Abwehr | IV, LV, RV, LAV, RAV, ZDM | 15, 3, 12, 8, 38, 24 |
| Sturm | ST, MS, LF, RF | 21, 35, 10, 21, 1, 12 |
| Mittelfeld | alle anderen | 12, 14, 30, 25, 9, 10 |
