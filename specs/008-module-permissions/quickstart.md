# Quickstart: Prüfen

```bash
supabase test db                 # pgTAP einschließlich module_permissions.test.sql
pnpm test && pnpm typecheck && pnpm lint && pnpm build
```

Erwartet:

1. **Bestand** (SC-001): Für jede Rolle, jeden Bereich und jedes Recht ist das Ergebnis ohne Anpassungen wie vorher; einzige Neuerung ist `player.invite`.
2. **Gleichheit**: TypeScript und SQL liefern für jede Rolle dieselben Rechte.
3. **Vergeben**: Ein Mannschaftsadmin ergänzt bei einem `viewer` `training.view`; die Person darf es sofort, nach dem Zurücknehmen nicht mehr.
4. **Grenzen** (SC-002): Einfügen mit Zusatzrechten direkt in die Tabelle, Entfernen einer Zuteilung mit Zusätzen, die man nicht hat, Vergeben oder Entziehen fremder Rechte, anderer Bereich, fremder Verein, Person ohne Admin-Rolle: jeweils abgelehnt.
5. **Trainer ohne Admin**: ein neu eingeladener Trainer kann Spielereinladungen anlegen, sehen, erneut senden und zurückziehen und die Mannschaft sehen, sonst nichts vergeben. Ein bestehender Trainer und eine vor der Umstellung offene Trainer-Einladung bleiben Admin.
6. **Freigabe**: Wem `post.approve` abgezogen ist, steht nicht im Prüferkreis; wem es ergänzt ist, steht darin.
7. **Modulrahmen**: Abschalten sperrt auch ergänzte Rechte.
