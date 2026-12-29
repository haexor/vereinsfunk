# Deploy und Migrationen

Plan 036: `apps/api` und `apps/worker` wenden `supabase/migrations` seit diesem Plan selbst an,
bei jedem eigenen Prozessstart -- nicht mehr manuell per `supabase db push` von einem
Entwicklerrechner aus.

## Produktion (haex.space)

| Dienst | Adresse bzw. Container |
| --- | --- |
| Web | `https://playerboard.de` (`vereinsfunk-web`) |
| API | `https://api.playerboard.de` (`vereinsfunk-api`) |
| Worker | `vereinsfunk-worker` |
| Supabase, selbst gehostet | `https://sb.playerboard.de` (`vereinsfunk-supabase-*`) |

Konfiguration: `~/Projekte/ansible` (separates Repository), Rollen `vereinsfunk-supabase` und
`vereinsfunk`, `inventory/haex.space.yml`.

**Vor jedem Playbook-Lauf** das Ansible-Repository aktualisieren (`git pull --ff-only`). Ein Lauf
von einem veralteten Stand kann abgebaute Dienste wieder starten, die dann dieselbe Domain
beanspruchen wie Vereinsfunk.

## Warum am Prozessstart, nicht in Ansible

`.github/workflows/images.yml` baut bei jedem Merge auf `main` neue Images. Watchtower auf
haex.space pollt GHCR pro Container und tauscht sie automatisch aus -- unabhängig von jedem
Ansible-Lauf (`~/Projekte/ansible`, Rolle `vereinsfunk`, rendert nur Config und lässt Images danach
von selbst weiterrollen). Ein Migrationsschritt, der nur in Ansible oder nur in der CI-Pipeline
liefe, würde bei einem reinen Watchtower-Swap nie erneut ausgeführt. Ein Hook direkt im
Prozessstart ist der einzige Punkt, den dieses Rollout-Modell zuverlässig trifft.

## Ablauf

1. Watchtower ersetzt `vereinsfunk-api`/`vereinsfunk-worker` durch ein neues Image.
2. Der Container startet neu. `packages/db-migrate`s `runPendingMigrations()` läuft als
   allererste Aktion (`apps/api/src/server.ts`, `apps/worker/src/index.ts`) -- vor jeder
   Route-Registrierung, vor jedem Repository-Zugriff.
3. `supabase db push --yes --workdir <erkannt> --db-url $DATABASE_URL` wendet ausstehende
   Migrationen an. Ohne ausstehende Migrationen ist das ein schneller No-Op.
4. Erst danach startet die Anwendung (`app.listen()` bzw. der Hatchet-Worker).

## Wenn der Container crash-loopt

Ein fehlgeschlagener Push wirft `MigrationError` unbehandelt -- der Prozess beendet sich mit
Exit-Code ≠ 0, `restart: unless-stopped`/`on-failure` startet ihn erneut, der nächste Versuch
scheitert an derselben Migration wieder. Das ist beabsichtigt: eine API, die still gegen ein halb
migriertes Schema weiterläuft, ist der unsichtbare Fehler, den dieser Plan beheben sollte (siehe
`plans/036-migrationen-beim-container-start-automatisieren.md`, "Why this matters").

Reaktion: `docker logs vereinsfunk-api` (bzw. `-worker`) zeigt die stderr-Ausgabe von
`supabase db push` mit der genauen fehlgeschlagenen Migration. Die Migrationsdatei korrigieren,
erneut nach `main` mergen -- **nicht** den Boot-Hook umgehen oder den Container manuell mit einer
älteren Migration weiterlaufen lassen.

## DATABASE_URL

Direkte Postgres-Verbindung (nicht die PostgREST-URL aus `SUPABASE_URL`), mit
Schema-Änderungsrechten -- das einzige Credential in diesem Projekt, das nicht über
`service_role`/PostgREST läuft. Lokal: `supabase status` zeigt den Wert (siehe `.env.example`).

Produktiv verbinden sich API und Worker als `postgres` über das interne Netz mit
`vereinsfunk-supabase-db:5432`. Die Rolle `vereinsfunk` baut die URL aus
`vereinsfunk_supabase.postgres_password` in `secrets/<host>.yml`. Nur Hosts ohne
`vereinsfunk.supabase.internal_network` verwenden stattdessen `vereinsfunk.supabase_db_url`.

## Bei Kompromittierungsverdacht: Datenbankpasswort rotieren

Anders als `SUPABASE_SERVICE_ROLE_KEY` (PostgREST/RLS-Bypass) ist `DATABASE_URL` eine echte
Postgres-Rolle mit Schema-Schreibzugriff -- der größte Blast-Radius eines einzelnen
Credentials in diesem Projekt (Entscheidung 3,
`plans/036-migrationen-beim-container-start-automatisieren.md`).

Die Dienste der selbst gehosteten Supabase teilen sich dieses Passwort. Ein neuer Wert in den
Secrets allein ändert es in der bestehenden Datenbank nicht. Dieser Ablauf ist nicht erprobt:

1. In der Datenbank für jede Rolle aus
   `roles/vereinsfunk-supabase/files/db/roles.sql` (Ansible-Repository) das neue Passwort mit
   `ALTER USER ... WITH PASSWORD` setzen.
2. `vereinsfunk_supabase.postgres_password` in `secrets/<host>.yml` eintragen.
3. Das Playbook mit den Rollen `vereinsfunk-supabase` und `vereinsfunk` ausführen.
4. `docker logs vereinsfunk-api`/`-worker` prüfen: "applying pending database migrations" ->
   "database migrations applied" bestätigt die Verbindung mit dem neuen Passwort.

## Client-IP hinter Traefik: `TRUST_PROXY_HOPS`

`vereinsfunk-api` ist in Produktion nur über Traefik erreichbar (`proxy`-Netzwerk der
Ansible-Rolle `vereinsfunk`, ein TLS-Hop). Ohne Konfiguration sieht Fastify als `request.ip` die
Adresse des Traefik-Containers. Dann teilen sich alle Besucher die Rate-Limits der öffentlichen
Routen (Einwilligungsseiten, Medien-Grants, Impressum, Playerboard), und der Hash einer digitalen
Einwilligungsantwort enthält die Proxy- statt der Client-IP.

`TRUST_PROXY_HOPS=1` im API-Container setzen (Ansible-Rolle `vereinsfunk`, API-Umgebung). Die API
übernimmt dann genau den letzten von Traefik angehängten `X-Forwarded-For`-Eintrag; vom Client
vorangestellte Einträge zählen nicht. Steht ein weiterer Proxy davor (z. B. ein CDN), die Zahl um
diesen Hop erhöhen. Lokal und in Tests bleibt der Standard `0` (Header wird ignoriert), denn ohne
vorgeschalteten Proxy könnte sonst jeder Client seine Adresse frei wählen.

## Meta aktivieren

Siehe [publishing.md](publishing.md#meta-aktivieren).
