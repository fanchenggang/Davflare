# Ein Laufwerk mit Cloudflare Workers und R2 einrichten

Verbinde einen privaten R2-Bucket, richte den Zugang ein und lade eine Testdatei hoch.

## Bucket vorbereiten

Aktiviere R2 und erstelle einen eigenen leeren Bucket. Lass den öffentlichen Zugriff deaktiviert. Für Speicher und Anfragen können Kosten anfallen.

[Cloudflare](https://dash.cloudflare.com/)

[R2-Kostenrechner](../r2-storage-costs/)

## Worker bereitstellen

1. Verbinde GitHub und wähle den Bucket aus. Verwende genau diesen Namen für die Bindung: `BUCKET`
2. Hinterlege die beiden Werte als Secrets. Verwende ein starkes, einzigartiges Passwort. `WEBDAV_USERNAME`, `WEBDAV_PASSWORD`
3. Prüfe die Befehle für Build und Bereitstellung: `npm run build`, `npm run deploy`

[Cloudflare Workers](https://deploy.workers.cloudflare.com/?url=https://github.com/fanchenggang/Davflare)

## Upload prüfen

Melde dich unter der Adresse des Workers an. Lade eine unkritische Datei hoch, aktualisiere die Seite und prüfe den Inhalt nach dem Download. Bei Anmeldeproblemen prüfe die Secrets und stelle den Worker erneut bereit.

Prüfe unter `/#/setup` Lese- und Schreibzugriffe sowie WebDAV. Teile einen Testordner mit Zugangscode und Ablaufdatum. Kontrolliere die Empfängeransicht im privaten Fenster und widerrufe den Link anschließend.

## Fehler bei der Einrichtung

Bei Speicherfehlern prüfe den Namen der Bindung und den tatsächlichen Bucket. Hat der Assistent die Secrets übersprungen, trage beide in den Worker-Einstellungen ein und veröffentliche erneut. Sichere bestehende Pages-Projekte vor der [Migration](https://github.com/fanchenggang/Davflare/blob/main/docs/deploy.md).

## Vor dem Import

Lade eine kleine Textdatei hoch, benenne sie um und vergleiche nach dem Download den Inhalt. Teste die widerrufene Freigabe in einem neuen privaten Fenster. Ist sie erreichbar, prüfe den Link. Beachte vor dem Import die [R2-Limits](../r2-storage-costs/).
