# ADR-015: Rolle als Vorlage mit einzelnen Zusätzen und Abzügen

Status: angenommen · 30. Dezember 2026 · Spezifikation: [specs/008-module-permissions](../../specs/008-module-permissions/spec.md)

## Kontext

Rechte hingen allein an der Rolle einer Mitgliedschaft. Wer einer Person ein einzelnes Recht geben oder nehmen wollte, brauchte eine weitere Rolle. Jeder Trainer (`team_manager`) konnte zugleich Mitglieder verwalten, und wer welche Rolle vergeben oder entfernen durfte, regelte eine Rangfolge.

## Entscheidung

- Die drei Mitgliedschaftstabellen bleiben die Zuteilungen, die Rolle ist die Vorlage. `added_permissions` und `removed_permissions` halten die Abweichungen. Wirksam ist `(Vorlage ∪ Zusätze) − Abzüge`; in SQL rechnet das `authz.membership_permissions`, in TypeScript `hasPermission`. Ein Test in `apps/api` hält die Vorlagen beider Seiten deckungsgleich.
- „Admin“ ist das Paar `member.invite` und `member.remove`; beide werden nur gemeinsam gesetzt oder abgezogen.
- Die Vorlage `team_manager` enthält das Paar nicht mehr. Bestehende Trainer und offene Trainer-Einladungen erhalten es als Zusatz, verlieren also nichts.
- Das neue Recht `player.invite` erlaubt, Spieler der eigenen Mannschaft einzuladen, ohne Mitglieder zu verwalten.
- Die Rangfolge entfällt. Vergeben, ändern und entfernen darf man nur, was man im Ziel-Geltungsbereich selbst hat. Beim Entfernen zählt `billing.manage` nicht, außer beim Inhaber.
- `billing.manage` wird nie als Zusatz vergeben, der Inhaber hat keine Abzüge, ein Rollenwechsel setzt die Abweichungen zurück.
- Die Spalten sind für angemeldete Nutzer beim Einfügen nicht beschreibbar. Geändert werden sie nur durch `public.set_membership_permissions`, das die erwarteten alten Werte vergleicht.

## Grenze

Ein schon offener Freigabeschritt behält seinen eingefrorenen Prüferkreis (`reviewer_snapshot`). Wer danach `post.approve` verliert, kann diesen Schritt noch entscheiden. Das galt bisher ebenso beim Entzug einer Rolle und bleibt unverändert.

## Verworfen

- Eine eigene Tabelle für Zuteilungen: sie hätte jede RLS-Richtlinie und jeden Leser der Mitgliedschaften doppelt geführt.
- Weitere Rollen je Rechtekombination: die Zahl wächst mit jedem Modul.

## Migration und Wiederherstellung

`2026123002_permission_adjustments.sql` ergänzt Spalten mit leerem Standard und füllt nur Trainerzeilen und offene Trainer-Einladungen. Sie löscht `authz.role_rank`, `authz.actor_max_role_rank` und die alte Signatur von `authz.can_remove_role`; API und Datenbank werden deshalb gemeinsam ausgerollt, die Web-App davor oder gleichzeitig: ein alter Web-Stand kann die angepassten Zuteilungen der Trainer nicht lesen und lädt ihre Sitzung nicht. Rückweg ist eine Folgemigration, die die früheren Funktionen wiederherstellt. Vorher müssen die Abweichungen gesichtet werden, weil sie dabei ihre Wirkung verlieren.
