# Quickstart: Card Creator prüfen

Voraussetzung: lokaler Stack, App über den Skill `run-web`.

```bash
supabase db reset && supabase test db
pnpm test && pnpm typecheck && pnpm lint && pnpm build
```

Erwartet: alle grün; `card_creator.test.sql` belegt, dass `authenticated` keine der Kartentabellen lesen oder schreiben kann und kein Fremdschlüssel Vereine verbindet.

## Im Browser

1. Als Trainer: Card Creator öffnen, Spieler mit Einwilligung wählen, Foto freistellen, Werte setzen, Version speichern, PNG laden. Das PNG ist 1488 × 1968 (Karte 1200 × 1680, ringsum Lichtschein), hat einen durchsichtigen Hintergrund und entspricht der Vorschau.
2. Als Trainer: für dieselbe Person über „Neue Karte“ zwei Karten desselben Typs anlegen, eine davon wieder löschen. Die Startseite zeigt nur Namen und Anzahl.
   Als Spieler derselben Mannschaft: nur gespeicherte Karten mit ihrem Verlauf, kein Bearbeiten.
3. Als Spieler einer anderen Mannschaft: Aufruf der Karte zeigt "nicht gefunden".
4. Einwilligung widerrufen: Karte zeigt den Platzhalter, die Fotodateien sind gelöscht.
5. Im Netzwerkprotokoll: Beim Freistellen geht keine Anfrage an einen fremden Host.
6. Eigenen Rahmen hochladen, anwenden, herunterladen.
7. Studio-Export mit drei Spielern importieren, zwei zuordnen.
