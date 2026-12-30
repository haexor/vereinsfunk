# Prüfen

1. `pnpm typecheck && pnpm lint && pnpm test && pnpm build`
2. App lokal starten (Skill `run-web`), als Vereinsadmin anmelden, eine Mannschaft wählen.
3. „Mitglieder“ → „Rechte“ → Trainer wählen → „Mannschaftsadmin“ einschalten. Erwartet: in vier Schritten erledigt, in der Liste steht „Mannschaftsadmin“.
4. Als dieser Trainer anmelden: Er kann ein Mitglied hinzufügen.
5. Als Mannschaftsadmin einem Spieler ein Recht geben und wieder nehmen. Ein Recht, das er nicht hat, ist gesperrt und begründet.
6. Modul der Mannschaft abschalten: die Schalter des Moduls sind gesperrt.
7. Breite 360 px: kein waagerechtes Scrollen; alle Schalter mit der Tastatur erreichbar.
