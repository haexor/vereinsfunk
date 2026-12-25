# DESIGN.md: Aussehen und Verhalten von Vereinsfunk

Dieses Dokument nennt Tokens, Komponenten und Layouts mit ihrem Ort und wiederholt keine Werte. Die
Werte stehen im Code. Abschnitt 8 nennt, was entschieden, im Code aber noch nicht umgesetzt ist.

**Extends**: none

[OPEN: Soll die Oberfläche auf `@haex-space/ui` aufbauen? Dann verweist `Extends` auf dessen
`DESIGN.md`, und hier stehen nur noch die Abweichungen. Bis dahin gelten die Regeln unten.]

## 1. Charakter

Ein ruhiges Arbeitswerkzeug für Ehrenamtliche: helle, warme Fläche, helle Karten mit feiner Linie,
runde Ecken. Farbe hebt die Hauptaktion und Zustände hervor und schmückt nicht. Texte sind deutsch,
kurz und sagen, was als Nächstes zu tun ist.

## 2. Farben und Tokens

**Werte stehen in**: `apps/web/app/assets/css/main.css`

| Token | Verwendung |
| ----- | ---------- |
| `forest` | Hauptaktion, aktive Auswahl, Links und Symbole |
| `lime` | Akzent auf dunkler Fläche, Fokusring, Textauswahl; kein Text auf heller Fläche |
| `coral` | Seltener Akzent; kein Fehlerzeichen |
| `oat` | Seitenhintergrund |
| `ink` | Haupttext |
| `--paper`, `--line` | Kartenfläche und feine Linien |
| `--muted` | Der einzige Grauton für Nebentext |

**Zustände:**

- **Rot** (`red-700`) heißt Fehler: eine Aktion ist fehlgeschlagen oder eine Eingabe ist falsch.
- **Gelb** (`amber-800`) heißt Hinweis oder Warnung: nichts ist fehlgeschlagen, etwas verdient Aufmerksamkeit.
- **Grün** (`forest`) heißt Erfolg.

Neue Oberflächen schreiben keinen Farbwert als Literal. Ausnahmen stehen in Abschnitt 8.

## 3. Typografie

`font-display` für Überschriften und große Zahlen, `font-sans` für alles andere. Beide Schriften sind
selbst gehostet (`apps/web/nuxt.config.ts`).

| Stufe | Verwendung |
| ----- | ---------- |
| `text-3xl`, `text-2xl` | Seitentitel |
| `text-base`, `text-lg`, `text-xl` | Titel von Karten und Abschnitten, Kennzahlen |
| `text-sm` | Fließtext und Eingaben |
| `text-xs` | Beschriftungen, Nebentext, kompakte Listen |
| `.eyebrow` | Kleine Zeile über einem Titel |

[OPEN: Bleiben die Zwischengrößen unter `text-xs` (9 bis 11 Pixel) erlaubt, oder wird `text-xs` die kleinste Stufe?]

## 4. Komponenten

**Gemeinsame Komponenten liegen in**: `apps/web/app/components/` und `apps/web/app/components/ui/`

| Komponente | Verwendung | Verhalten | Pfad |
| ---------- | ---------- | --------- | ---- |
| `Select*` | Auswahl aus einer festen Liste | Tastatur und Fokus über reka-ui | `components/ui/select/` |
| `SearchableSelect` | Auswahl aus einer langen oder gruppierten Liste | Suchfeld, Gruppen | `components/SearchableSelect.vue` |
| `PageSaveFab` | Speichern einer ganzen Seite | über `usePageSaveFab` anmelden, nie selbst einsetzen | `components/PageSaveFab.vue` |
| `KpiCard` | Eine Kennzahl | optional Symbol und Trend | `components/KpiCard.vue` |
| `UsageBar` | Verbrauch gegen eine Grenze | ohne Grenze nur der Wert | `components/UsageBar.vue` |
| `PlatformIcon` | Zeichen einer Zielplattform | Farbe der Plattform | `components/PlatformIcon.vue` |
| `.card` | Fläche für zusammengehörigen Inhalt | keine Karte in einer Karte | `assets/css/main.css` |

Symbole kommen aus `@lucide/vue`.

Ein natives `<select>` kommt in neuer Oberfläche nicht vor, weil es `Select*` gibt.

[OPEN: Woher kommen Button, Eingabefeld und Bestätigungsdialog, aus `@haex-space/ui` oder als eigene
Komponenten? Bis zur Entscheidung folgen Buttons und Felder ihrer direkten Umgebung.]

**Ein fehlender Baustein kommt zuerst in die gemeinsamen Komponenten und in diese Tabelle und wird erst
dann verwendet.** Er entsteht nicht lokal in einer Seite.

## 5. Layouts

| Layout | Verwendung | Bereiche | Pfad |
| ------ | ---------- | -------- | ---- |
| `default` | Alle Seiten eines Vereins | Seitenleiste mit Bereichswahl, Inhalt, Speichern-Knopf | `apps/web/app/layouts/default.vue` |
| `admin` | Plattformverwaltung | Seitenleiste, Inhalt | `apps/web/app/layouts/admin.vue` |
| `auth` | Anmeldung und Einladung | eine zentrierte Karte | `apps/web/app/layouts/auth.vue` |

`default` und `admin` setzen auf `components/AppShell.vue` auf. Die Inhaltsbreite legt das Layout fest,
nicht die Seite. Jede Seite muss auf dem Telefon ohne waagerechtes Scrollen bedienbar sein.

## 6. Interaktion und Rückmeldung

- **Erfolg**: der geänderte Zustand ist sichtbar; sonst ein kurzer Satz mit `role="status"` bei der Aktion.
- **Fehler einer Aktion**: ein roter Satz mit `role="alert"` bei der Aktion. Er sagt, was nicht ging und was hilft.
  Eingaben bleiben erhalten.
- **Falsche Eingabe**: roter Text direkt am Feld.
- **Hinweis**: gelber Text dort, wo die Person nach der Aktion hinsieht. Wechselt die Ansicht, steht er in der neuen.
- **Leer**: ein Satz, was hier erscheinen wird. Ein Ladefehler sieht nie wie eine leere Liste aus.
- **Löschen und Widerrufen**: ein eigener Bestätigungsdialog, der nennt, was gelöscht wird. Er ersetzt das
  `confirm()` des Browsers.
- **Tastatur und Fokus**: jedes bedienbare Element zeigt `.focus-ring`.

## 7. Gebote und Verbote

- Richtig: eine Hauptaktion je Ansicht in `forest`.
- Richtig: eine Zuordnung auch dann anzeigen, wenn ihr Ziel inaktiv ist.
- Falsch: Rot für Hinweise oder Gelb für Fehler.
- Falsch: einen weiteren Grauton für Nebentext einführen.

## 8. Ausnahmen

| Ort | Was abweichen darf | Warum |
| --- | ------------------ | ----- |
| `composables/platformLabels.ts` | Feste Farben | Markenfarben fremder Plattformen |
| Markenvorschau in `pages/marke.vue` und `pages/onboarding/index.vue` | Farben aus Eingaben | Zeigt die Farben des Vereins |

**Entschieden, im Code noch nicht umgesetzt.** Bestehende Stellen werden schrittweise umgestellt, neue
halten sich sofort daran:

- `--muted` und `--line` sind noch keine Tailwind-Farben; Nebentext nutzt viele feste Grauwerte.
- Viele Fehlermeldungen sind gelb statt rot.
- Bestätigungen laufen über `confirm()`.
- Mehrere Seiten nutzen ein natives `<select>`.

## 9. Prüfungen

Noch keine. Am dringendsten fehlt eine Prüfung gegen neue Farbwerte als Literal.
