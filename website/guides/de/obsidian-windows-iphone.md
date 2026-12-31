# Obsidian zwischen Windows und iPhone per WebDAV synchronisieren

Sende eine Notiz mit Bild aus dem vollständigen Windows-Tresor ans iPhone. Prüfe mit Remotely Save auch, ob die Änderung vom iPhone zurückkommt.

## Zwei lokale Tresore vorbereiten

Sichere beide Geräte getrennt. Bei Änderungen auf beiden Seiten [führe die Fassungen zuerst zusammen](../remotely-save-troubleshooting/#step-4). Wähle unter Windows einen Ordner außerhalb von OneDrive. Erstelle auf dem iPhone einen leeren Tresor ohne iCloud. Nutze pro Ordner [nur einen Dienst](https://obsidian.md/help/sync-notes).

## Zuerst von Windows hochladen

Installiere [Remotely Save](../obsidian-remotely-save/#step-2) auf beiden Geräten. Wähle am PC WebDAV und die HTTPS-Adresse mit `/webdav/` am Ende. Verwende `TripTest` als neuen Remote-Basisordner und lass den Ordnernamen aus der URL heraus.

Schreibe `PC-1` in `Check.md`, füge `map.png` ein und synchronisiere manuell. Prüfe ohne Verschlüsselung die Datei `TripTest/Check.md` im Weblaufwerk. Bei Verschlüsselung prüfe das Protokoll und gleiche die Verschlüsselungseinstellungen ab.

## Änderung vom iPhone zurückholen

Nutze dasselbe Konto, dieselbe URL und denselben Basisordner. Lass Obsidian bis zum Ende der manuellen Synchronisierung geöffnet. Öffne das Bild, ergänze `Phone-2` und synchronisiere erneut. Prüfe nach dem Abruf unter Windows beide Zeilen.

Bleibt der Tresor leer, pausiere und [prüfe den Pfad](../remotely-save-troubleshooting/). Ist das iPhone vollständig, beginne dort mit dem Upload.
