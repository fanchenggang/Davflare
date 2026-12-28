# Lesezeichen in Chrome und Edge per WebDAV synchronisieren

Teile Lesezeichen, Schlagwörter und Notizen zwischen zwei Rechnern mit Davflare oder WebDAV.

## Erweiterung installieren

Entpacke die Standardversion oder die Variante für neue Tabs. Aktiviere unter `chrome://extensions/` den Entwicklermodus und lade den Ordner mit `manifest.json` als entpackte Erweiterung.

[davflare-extension.zip · davflare-bookmark-newtab.zip](https://github.com/fanchenggang/Davflare/releases/latest)

## Verbindung wählen

Nutze für Davflare `https://drive.example.com` und deine Zugangsdaten. Bei WebDAV gib die vollständige HTTPS-Basis ein. `/webdav/` wird nicht ergänzt. Erforderlich sind Basic, MKCOL, ETags und bedingte Schreibvorgänge. Erlaube den Host, nutze dasselbe Konto und denselben Ordner `bookmarks`.

## Abgleich testen

Speichere mit `Alt+Shift+S` eine öffentliche Seite mit Schlagwort. Suche sie am zweiten Gerät mit `Alt+Shift+F`, ändere die Notiz und aktualisiere die erste Bibliothek.

## Offline bearbeiten

Die Erweiterung nutzt eine eigene Bibliothek. Sichere Chrome-Lesezeichen vor dem Import. Prüfe offene Änderungen nach der Verbindung. Lade bei Konflikten den Serverstand und vergleiche ihn vor dem Speichern mit dem Entwurf.

## Dieselbe Bibliothek in Edge öffnen

Aktiviere in `edge://extensions/` den Entwicklermodus und lade den entpackten Ordner. Warte nach dem Speichern in Chrome auf den Upload. Öffne die Erweiterung in Edge. Bei leerer Liste prüfe vor dem Import Modus, Websitezugriff und Ordner. Die integrierten Favoriten bleiben unverändert.
