# ADR-016: Card Creator zeichnet Karten als SVG im Browser

Status: angenommen (2026-12-31)

## Kontext

Vorschau und heruntergeladene Karte muessen uebereinstimmen, spaetere Animationen sollen dieselbe
Zeichnung nutzen, und Fotos von Kindern duerfen keinen fremden Dienst erreichen.

## Entscheidung

- `packages/card-renderer` liefert aus den Kartendaten ein SVG als Text, ohne Framework und ohne Netz.
  Bilder und Schrift werden nur als Data-URL angenommen; das PNG entsteht im Browser.
- Fotos werden im Browser freigestellt.
- Die Kartentabellen haben keine Rechte fuer `authenticated`; nur die API liest und schreibt.
- Der Card Creator legt keine Personen an. Er verweist auf Personen des Verzeichnisses.

## Folgen

- Text laesst sich ohne DOM nicht messen; lange Zeilen werden nach Schaetzung gestaucht.
- Die Regel "Spieler sehen nur die neueste Version" steht nur in der API.

Einzelheiten: `specs/012-card-creator/research.md`.

## Nachtrag: WebGL statt SVG

Die Karten werden im Browser mit WebGL2 gezeichnet, nicht als SVG. Licht, Glitzer und Feuer müssen auf Bewegung reagieren, das kann SVG nicht. PNG und MP4 entstehen aus demselben Shader auf dem Gerät. Der bestehende SVG-Renderer wird beim Einbau ersetzt.
