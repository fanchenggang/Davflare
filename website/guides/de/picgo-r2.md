# Markdown-Bilder mit PicGo auf R2 hosten

Lade Screenshots zu Davflare hoch und nutze öffentliche Bildlinks in Blog und Notizen.

## Bilddomain

Binde `images.example.com` zusätzlich an denselben Worker. Setze `SITES_HOST` ohne Protokoll oder Pfad und veröffentliche erneut. Nutze `drive.example.com` weiterhin separat für den Zugang.

## Im Browser testen

Aktiviere das Bilderhosting. Entferne private Details vor dem Einfügen. Kopiere den Markdown-Link und öffne ihn im privaten Fenster. Alle mit dem Link sehen das Bild.

## PicGo einrichten

Erstelle einen eigenen API-Schlüssel. Entpacke den Quellcode und importiere `picgo-plugin-davflare` als lokales Plugin. Verwende `https://drive.example.com` als Site URL, trage den Schlüssel ein und wähle Davflare als Uploader.

[picgo-plugin-davflare](https://github.com/fanchenggang/Davflare/tree/main/picgo-plugin-davflare)

## Defekte Links

Uploads gehen an `/api/images` im Speicher. Prüfe bei Fehlern Schlüssel und Schalter. Öffentliche Links wie `https://images.example.com/i/{id}` benötigen bei 404 eine Prüfung der Domain, des Workers und von `SITES_HOST`.

## Vorschau in Markdown

Füge den Bildlink in eine neue Notiz ein und öffne sie auf einem zweiten Gerät. Lokale Pfade funktionieren nur am Ursprungsgerät. Funktioniert der Link im privaten Fenster, prüfe die Freigabe externer Bilder im Editor.
