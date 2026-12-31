# Remotely Save synchronisiert Obsidian nicht? WebDAV-Fehler beheben

Prüfe Quelle, WebDAV und Ziel der Reihe nach. Pausiere die automatische Synchronisierung und sichere beide Tresore getrennt, bevor du Einstellungen änderst.

## Verbindungstest schlägt fehl

Führe den [WebDAV-Test](../webdav-errors/) mit derselben URL aus. 207 mit XML zeigt eine Verzeichnisantwort. Bei 200 mit Anmeldeseite prüfe Proxy und URL, bei 401 die Zugangsdaten und bei 403 Rechte und WebDAV-Einstellungen. Entferne Passwörter aus Protokollen.

## Verbindung steht, der Tresor bleibt leer

Vergleiche die [Basisordner](../obsidian-remotely-save/#step-2). Lade ohne Verschlüsselung `probe.md` manuell hoch. Liegt die Datei unter `Notes/Notes/probe.md` statt `Notes/probe.md`, prüfe den Ordnernamen in der URL. Teste den korrigierten Pfad mit einem neuen Tresor.

## Anhänge fehlen

Prüfe Groß- und Kleinschreibung im Markdown. Fehlt die Datei auf dem Server, prüfe Uploadfilter, Größenlimits und Fehler 413. Andernfalls prüfe Ausschlüsse am Ziel. Bei 507 [prüfe den Speicher](../r2-storage-costs/#step-4). Versuche es mit einem kleinen Bild.

## Beide Geräte haben dieselbe Notiz geändert

Sichere beide Fassungen außerhalb des Sync-Ordners als `PC.md` und `Phone.md`. Vergleiche sie und übernimm Änderungen in eine dritte Datei. Prüfe Links und Bilder und übertrage die Kopie in einen unbenutzten Remote-Ordner. Teste den Abruf mit einem leeren Tresor, bevor du fortfährst. Bewahre alle Originale bis zur Klärung der Konflikte auf.
