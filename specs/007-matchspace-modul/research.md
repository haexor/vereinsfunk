# Research: Ausbaustufe 1

## R1 Woher kommt der Viewer?

- **Entscheidung**: Paket im Matchspace-Repository, in Vereinsfunk mit festem Commit eingebunden.
- **Warum**: Dateiformat und Darstellung ändern sich zusammen mit der Erzeugung.
- **Verworfen**: Kopie nach Vereinsfunk (zwei Fassungen); Matchspace im iframe (zweite Anmeldung, eigene Zugriffskontrolle nötig).

## R2 Ladezeit (SC-003)

Gemessene Größen einer Szene mit 20 Figuren:

| Teil | Größe |
| --- | --- |
| Figuren, alle vier Detailstufen | rund 295 MB (je Figur 11,5 + 3,1 + 0,8 + 0,2 MB) |
| Bewegung (`.bones`) | rund 15 MB |

Kompression bringt wenig (gzip: 13 von 15 MB).

- **Entscheidung**: Das Skript speichert je Figur die Detailstufen getrennt. Die Ansicht lädt zuerst die gröbste (mit Bewegung
  rund 19 MB, rechnerisch etwa 3 s bei 50 Mbit/s) und verfeinert im Hintergrund, die feinste Stufe nur für nahe Figuren.
- **Offen**: Wie die grobe Stufe aussieht und ob die Zeit am Gerät erreicht wird, ist nicht gemessen.

## R3 Dateigrenze

Produktion erlaubt 50 MiB je Datei, die größte Szenendatei hat heute 15 MB. Keine Änderung am Server nötig. Der Plattenplatz
des Servers (rund 310 MB je Szene) ist vor dem Bereitstellen zu prüfen.

## R4 Zugriff

- **Entscheidung**: privater Bucket ohne Richtlinien für `authenticated`; die API prüft `matchspace.view` und das Modul und
  gibt signierte Adressen aus (10 Minuten, beim Nachladen neu anfordern).
- **Wer keine Rechte hat, bekommt 404**, nicht 403 (User Story 1, Szenario 5). Das PlayerBoard-Muster (404, dann 403) verrät,
  dass es den Datensatz gibt.
- Eigene Tabelle statt `fixtures`: Spiele im Kalender darf jedes Vereinsmitglied lesen (FR-004).

## R5 Kameras

Der Viewer hat Fernsehen, Frei, Verfolgen und Oben. "Spielersicht" fehlt, weil der eigene Kopf im Bild wäre. Sie kommt im
Viewer-Paket dazu, indem die eigene Figur ausgeblendet wird. Auswahl per Klick auf die Figur und Namensschalter (FR-020,
FR-021) werden beim Herauslösen geprüft und ergänzt, wo sie fehlen. Die Ballspur ebenso.

## R6 Vor einem zahlenden Verein

- Ein Teil der Figurenerzeugung (LHM++, Körpermodell) ist nicht kommerziell nutzbar.
- Die Szenen zeigen Aussehen und Bewegung Minderjähriger, auch des Gegners. Die Spec verlangt dafür vor dem Verkauf eine
  Datenschutz-Folgenabschätzung. Wer Szenen auf den Server legt, entscheidet der Betreiber.
