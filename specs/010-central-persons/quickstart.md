# Quickstart: Prüfen, ob es funktioniert

## Befehle

```bash
pnpm typecheck && pnpm lint && pnpm test && pnpm build
pnpm db:test:timestamps
supabase db reset && supabase test db && supabase db lint
```

## Abnahme

1. **Umstellung**: Vor der Migration Kadereinträge und Punktesummen zählen, danach vergleichen: identisch (SC-003). Eine Person mit Kader in Mannschaft B und Verzeichnismannschaft A hat zwei Zuordnungen.
2. **Zwei Mannschaften**: Person steht in beiden Listen, ein Profil.
3. **Trainer B**: sieht die Person, nicht den Namen von Mannschaft A, kann nur die Zuordnung zu B entfernen; Zuordnen zu A wird abgelehnt.
4. **Fremde Person**: Trainer ohne gemeinsame Zuordnung sieht sie weder in Liste noch per Id (SC-004).
5. **Kader**: kein "Neu anlegen"; "Person hinzufügen" hat die Mannschaft vorausgewählt und führt zum Kader zurück.
6. **Doppelt**: gleicher Name und Jahrgang ergibt den Hinweis, "Trotzdem anlegen" legt an.
7. **Abgleich**: Mannschaftswechsel in der Quelle ersetzt nur die Zuordnung der Quelle.
