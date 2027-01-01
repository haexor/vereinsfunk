# Arbeitsregeln fuer Codex und andere Entwicklungsagenten

## Architektur

- Lies vor Aenderungen `docs/product/implementation-plan.md` und relevante ADRs.
- `apps/*` darf `packages/*` importieren; Domain-Pakete kennen keine Frameworks.
- TypeScript ist strict. Alle Systemgrenzen werden mit Zod validiert.
- Supabase ist die fachliche Source of Truth; Workflow-Nachrichten enthalten nur IDs und kleine technische Metadaten.
- Provider werden ausschliesslich hinter Interfaces angesprochen.

## Sicherheit und Mandanten

- Jede mandantenbezogene Tabelle besitzt `organization_id`.
- Neue exponierte Tabellen brauchen RLS sowie positive und negative Isolationstests.
- Zusammengesetzte Fremdschluessel verhindern Cross-Tenant-Referenzen.
- Die Supabase Service Role darf nur in API und Workern verwendet werden, nie im Browser.
- Freigegebene Post-Versionen bleiben unveraenderlich; Aenderungen erzeugen eine neue Version.
- Externe Aktionen sind idempotent und werden auditiert.
- Medien sind standardmaessig privat. Keine Secrets oder vollstaendigen Medien-Payloads loggen.

## Agentenregeln aendern

- Agentenregeln werden nur in einem eigenen Pull Request geaendert, nie zusammen mit Programm, Spezifikation oder anderer Dokumentation. Das gilt auch fuer kleine Aenderungen.
- Agentenregeln sind alle Dateien, die Agenten als Anweisung lesen: `AGENTS.md`, `CLAUDE.md`, Skills, Berechtigungen, `.spaex/` und `.specify/`. Die vollstaendige Liste steht in `scripts/check-agent-rules-pr.mjs`; die CI lehnt gemischte Pull Requests damit ab.
- Faellt bei anderer Arbeit eine noetige Regelaenderung auf, bekommt sie einen eigenen Branch ab `main`.

## Definition of Done

- Relevante Tests, Typecheck, Lint und Build sind erfolgreich.
- Migrationen, RLS, Observability, Dokumentation und Wiederherstellung sind betrachtet.
- Bestehende Aenderungen anderer Personen bleiben erhalten.
