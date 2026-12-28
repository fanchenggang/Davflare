# rclone für WebDAV einrichten und Übertragungen prüfen

Prüfe mit rclone, ob sich Dateien über Davflare senden und wieder lesen lassen.

## Endpunkt

Bei Bedarf [Workers einrichten](../deploy-cloudflare-workers/). Aktiviere WebDAV und kopiere die Adresse wie `https://drive.example.com/webdav/` mit dem letzten Schrägstrich. Nutze die Zugangsdaten der Installation.

## Remote anlegen

Starte `rclone config`, nenne das Ziel `davflare` und wähle `webdav` sowie `other`. Gib URL und Zugangsdaten ein. Schütze die lokale Konfiguration.

## Übertragung testen

Starte in einem leeren Verzeichnis. Prüfe zuerst die Liste auf vorhandene Dateien gleichen Namens. Kontrolliere nach dem Upload die Webansicht.

```sh
rclone lsf davflare:
printf 'Davflare WebDAV test' > davflare-check.txt
rclone copyto davflare-check.txt davflare:davflare-check.txt
rclone cat davflare:davflare-check.txt
```

## Fehler beheben

Prüfe bei `401` den Zugang, bei `404` den Pfad und die WebDAV-Funktion. Nutze bei `413` für Dateien ab 100 MB den mehrteiligen Webupload. Prüfe bei `507` Limit und offene Uploads.

## Dateiinhalt vergleichen

In einer POSIX-Shell sollte `rclone cat` den Text `Davflare WebDAV test` ausgeben. Prüfe bei Abweichungen vor dem nächsten Schreiben den Pfad. Der [lokale Test](https://github.com/fanchenggang/Davflare/blob/main/docs/webdav-clients.md) mit rclone 1.75.2 umfasste chinesische Dateinamen und eine Binärdatei von 1 MiB. Prüfe das Einhängen separat.
