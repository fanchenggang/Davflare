# Legado unter Android über WebDAV sichern und wiederherstellen

Teste eine Sicherung, ohne dein gewohntes Bücherregal zu überschreiben.

## Lokale Kopie behalten

Exportiere zuerst eine lokale Sicherung. Trage in Legado unter WebDAV `https://drive.example.com/webdav/` und die Zugangsdaten ein. Nutze ein Testregal.

## Sicherung finden

Erstelle einen markanten Eintrag und sichere manuell. Prüfe Zeit und Größe im Weblaufwerk. Fehlt die Datei oder ist sie leer, brich ab.

## Wiederherstellung testen

Stelle die Sicherung auf einem Zweitgerät oder in einem leeren Profil wieder her. Suche den Eintrag. Im [früheren Gerätetest](https://github.com/fanchenggang/Davflare/pull/175) war das Präfix `d:` im DAV-XML wichtig. Prüfe bei leerer Liste Version und [Antwort](../webdav-errors/).
