# Private Cloud mit Cloudflare R2 und Workers einrichten

Dateien liegen in einem privaten R2-Bucket. Davflare regelt Anmeldung und Freigaben. Lade eine Testdatei hoch, teile sie befristet, widerrufe den Link und stelle die Datei aus dem Papierkorb wieder her.

## Bucket vorbereiten

Aktiviere R2 und erstelle einen eigenen leeren Bucket. Lass den öffentlichen Zugriff deaktiviert. Für Speicher und Anfragen können Kosten anfallen.

[Cloudflare](https://dash.cloudflare.com/)

[R2-Kostenrechner](../r2-storage-costs/) · [Kosten von R2 und S3 vergleichen](../r2-vs-s3/)

## Worker bereitstellen

1. Verbinde GitHub und wähle den Bucket aus. Verwende genau diesen Namen für die Bindung: `BUCKET`
2. Hinterlege die beiden Werte als Secrets. Verwende ein starkes, einzigartiges Passwort. `WEBDAV_USERNAME`, `WEBDAV_PASSWORD`
3. Prüfe die Befehle für Build und Bereitstellung: `npm run build`, `npm run deploy`

[Cloudflare Workers](https://deploy.workers.cloudflare.com/?url=https://github.com/fanchenggang/Davflare)

## Verbindung prüfen

Melde dich unter der zugewiesenen `workers.dev`-Adresse an. Prüfe unter `/#/setup`, ob R2 Lese- und Schreibzugriffe erlaubt. Zum Einbinden als Laufwerk aktiviere WebDAV und kontrolliere hier das Prüfergebnis.

## Den Zugriff mit zwei Ordnern testen

Melde dich künftig über die HTTPS-Adresse des Workers an. R2 speichert die Dateien, Davflare verwaltet Ordner und Freigaben. Lass die öffentliche Bucket-URL deaktiviert und gib dein Admin-Passwort niemals weiter.

1. Lege die Ordner `Private` und `Exchange` an. Schreibe auf deinem Rechner `Hello R2` in die Datei `test.txt`. Lade sie in `Exchange` hoch und benenne sie in `check.txt` um. Lade die Seite neu, suche die Datei und lade sie herunter.
2. Lege eine zweite Testdatei in `Private` ab. Gib nur `Exchange` mit einem Zugangscode für einen Tag frei. Probiere in einem privaten Fenster erst einen falschen, dann den richtigen Code. Du solltest `check.txt` sehen, aber keine Dateien aus `Private`.
3. Widerrufe den Link. Prüfe in einem neuen privaten Fenster, dass er keinen Zugriff mehr erlaubt. Bereits heruntergeladene Kopien bleiben erhalten.

## Datei wiederherstellen und Rechner verbinden

Verschiebe `check.txt` in den Papierkorb und stelle sie dort wieder her. Lade sie aus `Exchange` herunter und prüfe, ob sie noch `Hello R2` enthält. Auch der Papierkorb belegt Platz. Sichere deine Daten vor einem größeren Import separat.

Aktiviere WebDAV und kopiere die URL mit der Endung `/webdav/`. [Binde das Laufwerk zunächst schreibgeschützt ein](../webdav-mount/) und prüfe die Ordner. Bei 401 oder 404 [prüfe Zugangsdaten und Pfad](../webdav-errors/).

Lege in den Einstellungen ein Speicherlimit mit Reserve für laufende Uploads fest. Das Limit deckelt weder Anfragen noch die Kosten für Workers. [Schätze vor dem Import die R2-Monatskosten](../r2-storage-costs/).

## Fehler bei der Einrichtung

Bei Speicherfehlern prüfe den Namen der Bindung und den tatsächlichen Bucket. Hat der Assistent die Secrets übersprungen, trage beide in den Worker-Einstellungen ein und veröffentliche erneut. Sichere bestehende Pages-Projekte vor der [Migration](https://github.com/fanchenggang/Davflare/blob/main/docs/deploy.md).
