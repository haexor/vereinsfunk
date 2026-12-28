# 063 – PlayerBoard: eine Mannschaft, fünf klare Seiten

## Ergebnis

PlayerBoard zeigt immer die Mannschaft, die oben steht. Jede Information hat genau einen Ort. Trainer erfassen Punkte am Handy mit deutlich weniger Scrollen.

- **Menü:** Rangliste, Trainings, Spiele, Kader, Einstellungen. Die „Übersicht“ entfällt, die Rangliste ist der Einstieg.
- **Mannschaft:** Es gibt nur noch die Auswahl oben. Steht dort der Verein oder eine Abteilung, fragt die Seite „Welche Mannschaft?“ und schaltet oben um. Wer nur eine Mannschaft hat, wird nicht gefragt.
- **Punkte erfassen:** Kategorie oben wählen, darunter je Spieler eine Zeile.
- **Spiele:** eine Liste aller Spiele mit Ergebnis. Die Auswertung eines Spiels öffnet sich daraus, die Saison-Auswertung ist der zweite Reiter.
- **Kader:** zuerst die Liste; das Formular erscheint erst bei „Spieler hinzufügen“.
- **Einstellungen:** gelten für das, was oben gewählt ist. Statt „geerbt“ und „eigener Wert“ steht da, woher ein Wert kommt.

Klickbarer Entwurf (nur mit Freigabe des Betreibers): <https://claude.ai/artifact/Y9XUb9TuhvEM7jHmexdKDE>

**Nicht enthalten:** neue Kennzahlen, Anwesenheit als eigene Funktion, die öffentliche Mannschaftsseite, die Veo-Verbindung, Änderungen an Datenbank oder Rechten.

## Ausgangslage und Evidenz

Geplant auf `ce03acc` am 2026-12-28, mit Bildschirmfotos der laufenden App.

1. **Zwei Mannschaftswahlen, die sich widersprechen.** Oben kann „SV Nordstadt 1921, Verein“ stehen, rechts „U13“ (`PlayerboardTeamPicker`, gemerkt in `vf-playerboard-team`). Farben und Logo folgen der oberen Wahl, die Daten der rechten.
2. **Die Übersicht wiederholt andere Seiten.** `PlayerboardSeasonSummary` zeigt Rangliste und Trainings, `PlayerboardVeoOverview` dieselbe Saison-Karte wie „Spiele“.
3. **Formulare vor Inhalten.** Der Kader beginnt mit sechs Eingabefeldern.
4. **Spiele sind nicht auf einen Blick zu sehen.** Man sieht eines; die anderen stecken in einem Dropdown.
5. **Die Saison-Auswertung beginnt mit vier Reihen Schaltern**, bevor ein Wert erscheint.
6. **Punkte erfassen:** eine Karte je Spieler mit allen Kategorien. Bei 15 Spielern und drei Kategorien sind das viele Bildschirme (aus dem Code geschlossen; die Demodaten haben keinen Kader).
7. **Einstellungen haben eine dritte Auswahl** (Verein, Abteilung, Mannschaft) neben der oberen.

## Regeln

- Die gewählte Mannschaft ist der Arbeitsbereich. PlayerBoard merkt sich keine eigene.
- Kategorien und Einstellungen einer Ebene sieht, wer oben diese Ebene wählt. Die Frage „Welche Mannschaft?“ erscheint dort nicht.
- Rechte und Sichtbarkeit bleiben, wie sie sind (Plan 052). Trainer sehen Entwürfe und erfassen, Spieler lesen.
- Alte Adressen leiten weiter: `/playerboard/rangliste` auf `/playerboard`.
- Das Zuordnen von Rückennummern wandert von der Spieleliste auf die Seite des Spiels. Die Liste sagt, wenn etwas offen ist.
- Die Auswahlliste auf der Seite eines Spiels bleibt.

## Pakete

1. **Rahmen:** Mannschaft aus dem Arbeitsbereich, „Welche Mannschaft?“, Menü, Rangliste als Einstieg.
2. **Trainings und Kader:** Punkte je Kategorie, Kader als Liste mit Formular auf Wunsch.
3. **Spiele:** Liste, Seite des Spiels mit Zuordnung, ein zusammengefasster Filter in der Saison-Auswertung.
4. **Einstellungen:** folgen dem Arbeitsbereich, verständliche Sätze statt „geerbt“.

Jedes Paket ist ein eigener PR mit Tests, Typecheck, Lint, Build, Browserdurchlauf und Review. Alte Farbwerte in den angefassten Dateien werden durch Tokens aus `DESIGN.md` ersetzt.

## Risiken und offene Entscheidungen

- **Wechsel oben statt rechts:** Trainer mehrerer Mannschaften wechseln über die Auswahl oben, die dann auch für Verein und Social Media gilt. Vor Paket 1 zu prüfen: Kann jede Rolle mit `training.view` dort ihre Mannschaft wählen, auch Spieler?
- **Punkte je Kategorie statt je Spieler:** passt, wenn Trainer eine Kategorie für alle nacheinander vergeben. Wer lieber Spieler für Spieler bewertet, muss zwischen den Kategorien wechseln.

## Umsetzung Paket 1: Abweichungen

- Oben waren bisher nur Mannschaften mit eigener Rolle wählbar. Wer eine Abteilung oder den Verein leitet, kann jetzt jede Mannschaft darunter wählen und hat dort die Rechte der höheren Ebene (`selectableTeams`, `anchorScopes`). Neue Rechte entstehen dadurch nicht. In großen Vereinen wird die Auswahl für die Leitung lang.
- Damit ist die offene Frage aus den Risiken beantwortet: Spieler wählen oben ihre Mannschaft wie bisher.
- Ein geöffnetes Training stellt oben seine Mannschaft ein; wer dann wechselt, landet in der Trainingsliste.
- Bis Paket 4 zeigen Kategorien und Einstellungen nur die Ebenen bis zur oben gewählten.

## Umsetzung Paket 2: Abweichungen

- Der Kader zeigt „hat ein Konto“ oder „noch kein Konto“. „Einladung offen“ aus dem Entwurf kennt die Schnittstelle nicht.
- Unter den Kategorien steht für Trainer der Wertebereich, weil Werte auch getippt werden können.
- Die Summe je Spieler und Training entfällt wie im Entwurf; Summen zeigt die Rangliste.
- „Löschen“ und „Wieder als Entwurf“ eines Trainings stehen unter „Bearbeiten“.

## Umsetzung Paket 3: Abweichungen

- Die Wahl „Saison / Gesamt“ bleibt über der Liste, obwohl der Entwurf sie nicht zeigt.
- Die Saison-Tabelle je Spieler entfällt auf „Alle Spiele“; die Werte stehen in der Saison-Auswertung unter „Spieler“.
- Zugeordnet wird auf der Seite des Spiels unter „Spieler“.
- Die Spielkarte mit allen Werten zeigt nur noch die öffentliche Mannschaftsseite.

## Umsetzung Paket 4: Abweichungen

- „Allgemein“ ist der erste Reiter der Einstellungen, wie im Entwurf.
- Auch die Ebene, die nichts erbt, wird benannt: „Nicht festgelegt“ oder „Standard: Nur die eigene Mannschaft“.
- Der Satz zur öffentlichen Seite zeigt den gespeicherten Stand, nicht die noch offene Auswahl.
- Woher ein Wert kommt, liefert die vorhandene Auflösungsregel in `packages/domain` jetzt mit.
