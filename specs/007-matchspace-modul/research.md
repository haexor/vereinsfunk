# Research: Ausbaustufe 1

## R1 Woher kommt der Viewer?

- **Entscheidung**: Paket im Matchspace-Repository, in Vereinsfunk mit festem Commit eingebunden.
- **Warum**: Dateiformat und Darstellung ändern sich zusammen mit der Erzeugung.
- **Verworfen**: Kopie nach Vereinsfunk (zwei Fassungen); Matchspace im iframe (zweite Anmeldung, eigene Zugriffskontrolle nötig).

## R2 Nachladen statt ganz laden (SC-003)

Es ist kein Video. Der Browser bekommt die Figuren und ihre Bewegung und zeichnet daraus selbst, deshalb ist die Kamera frei.
Gemessen an einer Szene von 12 s mit 20 Figuren: Figuren rund 295 MB (je Figur 11,5 + 3,1 + 0,8 + 0,2 MB in vier
Detailstufen), Bewegung rund 15 MB, Kompression bringt wenig.

- **Figuren** ändern sich während eines Spiels nicht: je Figur einmal laden, gröbste Stufe zuerst (20 Figuren rund 3 MB),
  feinere nur für nahe Figuren, im Browser zwischenspeichern.
- **Bewegung** wächst mit der Spiellänge: heute rund 64 kB je Figur und Sekunde, bei 22 Figuren rund 11 Mbit/s und für 90
  Minuten rund 7 GB. Sie wird in Abschnitten von wenigen Sekunden nachgeladen, mit Vorlauf. Kompakter gespeichert (je
  Knochen Drehung und Ort in 16 Bit) sind rechnerisch etwa 3,5 Mbit/s möglich.
- **Verworfen**: auf dem Server rendern und als Video streamen. Das braucht je Zuschauer dauerhaft Rechenleistung einer GPU.
- **Gemessen** (2026-12-27, Matchspace-Zweig `038-progressive-loading`): vor dem ersten Bild 28 bis 32 MB statt rund 310 MB;
  bei 50 Mbit/s nach 5,8 s abspielbereit (SC-003 verlangt 5 s). Weniger ginge, indem zuerst nur die gröbste Stufe geladen wird.
- **Offen**: Messung an Telefon und echter Grafikkarte; die kompakte Speicherung der Bewegung ist nicht gebaut.

## R3 Wo die Daten liegen

- **Entscheidung** (Betreiber): eigener Server mit GPU für das Matchspace-Backend; Vereinsfunk nur Oberfläche.
- **Folge**: keine Spieltabellen und kein Bucket in Vereinsfunk.
- **Zum Start** rechnet der Rechner des Betreibers. Der Matchspace-Dienst, der nur ausliefert und keine GPU braucht, läuft auf
  dem vorhandenen Server (am 2026-12-27: 434 GB frei); fertige Ergebnisse werden dorthin kopiert.
- **Später**, wenn das Angebot etabliert ist, ziehen Dienst, Daten und Berechnung auf einen GPU-Server. Für Vereinsfunk
  ändert sich dabei nur die Adresse des Dienstes.
- **Verworfen**: vom Rechner des Betreibers ausliefern (nicht immer an, müsste aus dem Internet erreichbar sein).

## R4 Zugriff

- **Entscheidung**: Die Vereinsfunk-API prüft `matchspace.view` und das Modul für die Mannschaft und unterschreibt eine Marke
  (Mannschaft, Ablauf nach 10 Minuten, HMAC mit gemeinsamem Geheimnis aus der Umgebung). Der Matchspace-Dienst prüft sie und
  liefert nur Daten dieser Mannschaft, mit CORS nur für die Vereinsfunk-Adresse.
- **Wer keine Rechte hat, bekommt 404** (User Story 1, Szenario 5), von beiden Diensten.
- **Verworfen**: alle Daten durch die Vereinsfunk-API leiten (belastet den kleinen Server mit dem ganzen Datenstrom).

## R5 Kameras

Der Viewer hat Fernsehen, Frei, Verfolgen und Oben. "Spielersicht" fehlt, weil der eigene Kopf im Bild wäre. Sie kommt im
Viewer-Paket dazu, indem die eigene Figur ausgeblendet wird. Auswahl per Klick auf die Figur und Namensschalter (FR-020,
FR-021) werden beim Herauslösen geprüft und ergänzt, wo sie fehlen. Die Ballspur ebenso.

## R6 Vor einem zahlenden Verein

- Ein Teil der Figurenerzeugung (LHM++, Körpermodell) ist nicht kommerziell nutzbar.
- Die Szenen zeigen Aussehen und Bewegung Minderjähriger, auch des Gegners. Die Spec verlangt dafür vor dem Verkauf eine
  Datenschutz-Folgenabschätzung. Welche Szenen auf den Server kommen, entscheidet der Betreiber.
