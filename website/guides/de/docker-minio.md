# Docker Compose mit einem vorhandenen MinIO-Bucket verbinden

Verbinde Davflare mit der S3-API von MinIO und teste nach einem Neustart den Download.

## Privaten Bucket vorbereiten

Erstelle nach der [Compose-Anleitung](../docker-s3/) einen leeren privaten Bucket mit eingeschränktem Schlüssel. Verwende die vom Container erreichbare [S3-API](https://docs.min.io/aistor/administration/console/). Die Konsole hat eine andere Adresse.

## Endpunkt festlegen

Behalte Zugangsdaten und Region in `deployment/.env`. Ersetze URL und Bucket im Beispiel. Im Container verweist localhost auf den Container selbst.

```ini
S3_ENDPOINT=https://s3.example.com
S3_BUCKET=davflare-test
S3_PATH_STYLE=true
```

## Speicherung testen

Führe die Befehle im Projektverzeichnis aus. Lade unter `http://localhost:8080` eine kleine Datei hoch und prüfe den Bucket. Vergleiche den Download nach `docker compose restart davflare`. Prüfe bei HTML-Antworten API-Host und Proxy-Pfad.

```sh
docker compose up -d --build
docker compose ps
```
