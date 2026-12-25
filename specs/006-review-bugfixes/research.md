# Research

**R1 Umleitungen in Chromium.** Decision: lokaler CONNECT-Proxy, der jede Zieladresse prüft und sich mit der geprüften Adresse verbindet. Rationale: Playwright ruft Route-Handler nur für die erste URL einer Umleitungskette auf; der Proxy sieht jede Verbindung und verhindert zugleich DNS-Rebinding. Alternatives: Umleitungen im Route-Handler auflösen (`route.fulfill` mit 3xx wird nicht erneut abgefangen).

**R2 Ungültige Freigabe bei eingeplantem Beitrag.** Decision: beim Ausführen prüfen, Einplanung stornieren, Beitrag auf `changes_requested`. Rationale: ein Ort deckt alle Auslöser ab. Alternatives: jeden invalidierenden Trigger erweitern (vier Stellen, eine vergessene genügt).

**R3 Kandidat für eingeplanten Beitrag.** Decision: offene Einplanungen in derselben Transaktion stornieren; bei laufender oder erfolgter Veröffentlichung abweisen. Alternatives: immer abweisen (Beiträge mit ungültiger Freigabe hingen fest).

**R4 Rollen unterhalb des Vereins.** Decision: Scope-Zuordnung mit dem Service-Client lesen, danach `requirePermission`. Rationale: Muster aus `modules.ts` und den Playerboard-Routen. Alternatives: RLS auf `teams`/`departments` erweitern (vergrößert die Sichtbarkeit).

**R5 Gemeinsamer Nachweis.** Decision: nur das Kettenende (`superseded_by is null`) hält die Datei. Alternatives: jede Zeile hält sie (ein widerrufener Nachfolger verhinderte die Löschung für immer).
