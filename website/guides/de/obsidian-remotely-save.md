# Obsidian auf PC und Handy mit Remotely Save und WebDAV abgleichen

Sichere deine Notizen. Prüfe die Übertragung zwischen Rechner und Telefon mit einer Notiz und einem Bild.

## Adresse ermitteln

Die Synchronisierung speichert deine Notizen privat im Laufwerk. Wie du einzelne Seiten für Leser freigibst, zeigt die [Anleitung zur Veröffentlichung](../publish-obsidian/).

Starte am vollständigen Tresor. Aktiviere WebDAV, kopiere Adresse und Benutzername aus dem WebDAV-Menü und nutze das Passwort aus `WEBDAV_PASSWORD`.

![WebDAV-Adresse und Benutzername im Obsidian-Bereich von Davflare](../../../obsidian-sync-de.png)

## Erweiterung einrichten

Installiere Remotely Save in den Community-Erweiterungen. Wähle Webdav, Basic und Tiefe `1`. Ersetze `https://drive.example.com/webdav/` durch deine Adresse. Verwende denselben entfernten Basisordner, standardmäßig den Tresornamen. Teste die Zugangsdaten.

[Remotely Save](https://github.com/remotely-save/remotely-save)

Lass die Serveradresse mit `/webdav/` enden. Trage auf beiden Geräten `FieldNotes` als entfernten Basisordner ein und bestätige die Änderung.

## Zweites Gerät

Synchronisiere `sync-test.md` mit Bild vollständig. Erstelle am zweiten Gerät einen leeren gleichnamigen Tresor, synchronisiere und prüfe das Bild. Ergänze eine Zeile und überprüfe sie nach erneutem Abgleich am ersten Gerät.

Suche nach dem ersten Abgleich im Laufwerk nach `FieldNotes/sync-test.md`. Steht der Ordner auch in der URL, kann er doppelt angelegt werden.

## Notizen fehlen

Vergleiche die tatsächlichen Zielordner. Bei `413` müssen Dateien kleiner als 100 MB sein. Überspringe größere Anhänge und sichere sie separat. Auch Löschungen können synchronisiert werden.

[WebDAV-Fehler beheben](../webdav-errors/)

## Die Notiz kommt ohne Bild an

Lies im Quellmodus den Anhangspfad ab. Vergleiche ihn im Weblaufwerk einschließlich Großschreibung. Fehlt das Bild dort, prüfe Größe und Filter am Sender. Ist es vorhanden, prüfe Vault und Anhangsordner am Ziel und starte einen einzelnen Abgleich.

## Was tun, wenn auf beiden Geräten schon Notizen liegen?

Pausiere den automatischen Abgleich und sichere beide Tresore getrennt. Teste mit einem leeren Tresor und einem ungenutzten Remote-Ordner. Vergleiche gleichnamige Dateien, führe die gewünschten Änderungen zusammen und prüfe beide Geräte, bevor du den automatischen Abgleich wieder einschaltest.

## Einmaliger Umzug oder laufende Synchronisierung?

Beende die Bearbeitung am alten Gerät und pausiere den automatischen Abgleich auf beiden Geräten. Sichere den ganzen Tresor mit Anhängen und dem versteckten Ordner `.obsidian` außerhalb des synchronisierten Ordners.

- **Notizen auf ein neues Gerät übertragen** — Für einen einmaligen Umzug kopierst du den Tresor in einen neuen Ordner. Wähle am Computer „Ordner als Tresor öffnen“. Erstelle am Handy einen leeren Tresor und kopiere die Dateien mit der Dateiverwaltung hinein. Nach der Kontrolle bist du fertig.
- **Computer und Handy synchronisieren** — Für dauerhaften Abgleich wählst du denselben WebDAV-Basisordner und startest am neuen Gerät mit einem leeren Tresor. Warte vor dem Download auf den vollständigen Upload. Nutze nur einen Synchronisierungsdienst pro Ordner.

Prüfe eine neue und eine alte Notiz, ein eingebettetes Bild und einen internen Link. Teste beim Abgleich auch eine Änderung in Gegenrichtung. Fehlt etwas, stoppe beide Clients, behalte die Teilkopie und öffne vor dem nächsten Versuch die Sicherung in einem neuen Ordner.

[Sync-Methoden vergleichen](../obsidian-sync-options/) · [Windows und iPhone abgleichen](../obsidian-windows-iphone/) · [Fehler in Remotely Save beheben](../remotely-save-troubleshooting/)
