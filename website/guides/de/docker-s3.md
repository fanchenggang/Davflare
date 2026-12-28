# Privater Speicher mit Docker Compose und S3

Betreibe Davflare auf deinem Server und teste die Datenhaltung vor der Freigabe.

## Speicher vorbereiten

Installiere Docker Compose und erstelle einen leeren privaten Bucket mit eigenen Zugangsdaten. Prüfe bedingte Schreibvorgänge, mehrteilige Uploads, Bereichsabrufe, Listen und Metadaten.

## Konfigurieren und starten

Lege `deployment/.env` nur für dich lesbar an. Ersetze die Beispielwerte, lasse `S3_ENDPOINT` bei AWS-Standardzugriff weg und prüfe die Pfadoption beim Anbieter. Halte die Datei aus Git heraus. Starte im Projektverzeichnis.

```ini
WEBDAV_USERNAME=replace-user
WEBDAV_PASSWORD=replace-with-a-unique-password
S3_BUCKET=replace-bucket
S3_ENDPOINT=https://s3.example.com
AWS_REGION=us-east-1
AWS_ACCESS_KEY_ID=replace-id
AWS_SECRET_ACCESS_KEY=replace-secret
S3_PATH_STYLE=true
```

```sh
docker compose up -d --build
docker compose ps
```

## Daten prüfen

Lade unter `http://localhost:8080` eine Testdatei hoch. Führe danach `docker compose restart` aus, melde dich erneut an und vergleiche den Download. Prüfe bei Fehlern `S3_BUCKET` und Zugangsdaten. Ein Bucketwechsel kopiert keine Daten.

## Fernzugriff

Standardmäßig ist nur lokaler Zugriff möglich. Richte HTTPS am Reverse Proxy ein, erhalte den Host-Header und ergänze `PUBLIC_ORIGIN=https://drive.example.com`. Wiederhole den Startbefehl.
