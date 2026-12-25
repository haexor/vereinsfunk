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

Instagram lädt Bilder asynchron: vor `media_publish` fragt der Publisher den Containerstatus bis zu
15-mal ab. Ein Aufruf dauert dadurch bis zu einer halben Minute länger, bei hängenden
Statusabfragen rund 100 Sekunden. Reverse-Proxys vor der API müssen das zulassen.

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
