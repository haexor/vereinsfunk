# Publishing-Betrieb

## Sicherheitsmodell

Vereinsfunk besitzt eine Meta-Entwickler-App als OAuth-Client, aber keine Social-Media-Konten
der Vereine. Ein berechtigter Vereinsadministrator verbindet jeweils sein eigenes Instagram-
Professional-Konto, seine Facebook-Seite oder künftig eine LinkedIn-Unternehmensseite.
Ein Plattform-Admin gibt das Client-Secret im Browser ein und übermittelt es an die API.
Gespeicherte Client-Secrets und Zugriffstokens werden anschließend weder aus Supabase noch in
einer API-Antwort an den Browser zurückgegeben, und erreichen auch keine Workflow-Payloads.

Es gibt zwei unabhängige Schutzschichten:

1. `PUBLISHING_MODE=disabled` im Deployment verhindert OAuth-Start und jedes Einplanen bzw.
   Ausführen einer Veröffentlichung. Das ist der produktionssichere Standard.
2. Bei `PUBLISHING_MODE=live` ist der Schalter **Plattform-Administration → Einstellungen →
   Veröffentlichungen** der sofort wirksame, globale Not-Aus. Er wird in Supabase gespeichert;
   fehlende oder `false` gesetzte Konfiguration blockiert fail-closed mit `publishing_disabled`.

Das Deaktivieren löscht keine Kanäle und ändert keine bereits wartenden Veröffentlichungen. Es
verhindert nur neue Sendevorgänge, bis ein Plattform-Admin bewusst wieder aktiviert.

## Einplanung und Freigabe

Beim Ausführen prüft `claim_publication_for_execution` erneut, was beim Einplanen galt. Ist die
eingeplante Fassung nicht mehr die aktuelle oder ihre Freigabe invalidiert, wird die Einplanung
storniert (`cancelled`, mit Versuchszeile) und die API antwortet mit `409 version_not_current` bzw.
`409 approval_invalidated`. Bei invalidierter Freigabe geht der Beitrag zurück auf
`changes_requested`; nach erneuter Freigabe lässt sich dieselbe Fassung wieder einplanen.

Ist der Kanal inzwischen getrennt, für den Beitrag nicht mehr freigegeben oder ohne die vorgeschriebene
verantwortliche Person, gilt die Einplanung als gescheitert (`failed`, Versuchszeile mit
`channel_not_allowed`), und der Beitrag steht bei „Braucht dich“. `action_required` hält das Senden nicht
auf: Diesen Stand bekommt ein Kanal schon sieben Tage vor Ablauf seines Zugangs.

Instagram lädt Bilder asynchron: vor `media_publish` fragt der Publisher den Containerstatus bis zu
15-mal ab. Ein Aufruf dauert dadurch bis zu einer halben Minute länger, bei hängenden
Statusabfragen rund 100 Sekunden. Reverse-Proxys vor der API müssen das zulassen.

## Eingeplante Beiträge

Der Worker sucht jede Minute (`publish-due-posts`) nach Veröffentlichungen, deren Zeit in der letzten
Stunde gekommen ist, und ruft je Eintrag `POST /v1/internal/publications/:id/execute` der API auf. Er
kennt nur die ID. Die API prüft Not-Aus, Medien, Freigabe und Fassung und sendet. Zwei gleichzeitige
Aufrufe senden einmal, weil `claim_publication_for_execution` den Eintrag nur einmal vergibt.

Was länger als eine Stunde überfällig ist oder keine Zeit hat, erscheint nicht mehr von selbst. Der
Beitrag steht dann bei „Braucht dich“ und fragt nach einer neuen Zeit.

**Einrichten:** `INTERNAL_API_TOKEN` (mindestens 32 Zeichen, `openssl rand -hex 32`) in API und Worker
gleich setzen, dazu `API_INTERNAL_BASE_URL` im Worker, zum Beispiel `http://vereinsfunk-api:4201`. Der
Worker startet auch ohne beide, stößt dann aber nichts an; die Beitragsseite lässt das Einplanen in
diesem Fall nicht zu. Nur eine der beiden Angaben ist ein Startfehler. Die Route liegt unter der
öffentlichen Adresse der API; der Reverse-Proxy sollte `/v1/internal/` nach außen sperren.

**Beobachten:** Je Lauf mit Arbeit schreibt der Worker eine Zeile `due publications processed` mit
`due`, `sent`, `refused`, `failed` und `overdue`, ohne Inhalte. `refused` sind Absagen der API, etwa
ein nicht freigegebenes Bild; der Eintrag wird bis zum Ablauf der Stunde erneut versucht. Passen die
Schlüssel nicht zusammen, schlägt der Lauf in Hatchet fehl.

### Veröffentlichungen anhalten

- **Alles:** Schalter in der Plattform-Administration ausschalten. Fällige Einträge bleiben liegen.
  Nach dem Einschalten erscheint nur, was höchstens eine Stunde überfällig ist.
- **Ein Beitrag:** auf der Beitragsseite „Planung aufheben“. Das geht auch bei ausgeschaltetem Schalter,
  aber nur für Kanäle, die noch nicht begonnen haben.

### Nach einem Ausfall aufräumen

1. Überfällige zählen. Diese Beiträge brauchen eine neue Zeit durch die Vereine:

   ```sql
   select organization_id, count(*) from public.publications
   where status = 'queued' and scheduled_for < now() - interval '1 hour' group by 1;
   ```

2. Mitten im Senden abgebrochene Einträge finden. Ob sie erschienen sind, weiß nur die Plattform:

   ```sql
   select id, platform, updated_at from public.publications
   where status = 'uploading' and updated_at < now() - interval '30 minutes';
   ```

   Auf dem Kanal nachsehen und den Eintrag dann auf `published` oder `failed` setzen, im Zweifel auf
   `action_required`. Danach `select public.settle_post_publications('<post_id>');` ausführen, damit der
   Beitrag den richtigen Stand zeigt. Nie auf `queued` zurücksetzen, solange unklar ist, ob er
   erschienen ist: Er würde sonst doppelt veröffentlicht.

## Meta aktivieren

1. In Meta for Developers eine Vereinsfunk-App anlegen und die beiden exakten Callback-URLs
   registrieren:

   - `https://vereinsfunk-api.haex.space/v1/channels/connect/instagram/callback`
   - `https://vereinsfunk-api.haex.space/v1/channels/connect/facebook/callback`

2. In `inventory/haex.space.yml` setzen:

   ```yaml
   vereinsfunk:
     publishing:
       mode: live
       providers: meta
   ```

3. Rolle ausrollen, API-Gesundheit prüfen und unter **Plattform-Administration → Einstellungen →
   Social-Media-Provider** Client-ID, Secret und Graph-Version hinterlegen. Das Secret wird dabei
   mit dem serverseitigen `SECRET_BOX_KEYS`-Schlüsselring verschlüsselt und nie wieder angezeigt.
4. Den Meta-Sandbox-/App-Review-Nachweis in
   `docs/evidence/meta-publishing-spike.md` aktualisieren.
5. Erst anschließend den globalen Publishing-Schalter in der Plattform-Administration aktivieren.

Die Container starten ohne Provider-Credentials; ein nicht konfigurierter Provider verweigert
OAuth und Publishing fail-closed. So lassen sich Credentials ohne erneutes Deployment rotieren.

## Weitere Provider

Twitter/X und LinkedIn nutzen dieselbe Laufzeitkonfiguration wie Meta -- Client-ID und Secret
werden ebenfalls unter **Plattform-Administration → Einstellungen → Social-Media-Provider**
hinterlegt, nicht per Deployment injiziert. Aktuell sind echte Twitter/X- und LinkedIn-Adapter
nicht implementiert; `PUBLISHING_MODE=live` verweigert diese Provider daher beim Start. Ein
`providers: meta,twitter,linkedin`-Eintrag für diese beiden darf erst mit einem getesteten
Adapter-Release aktiviert werden.
