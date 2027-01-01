# Davflare

[English](README.md) · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · **Deutsch** · [Русский](README.ru.md)

**Dateien und Lesezeichen in deiner eigenen Cloud.**

Betreibe Davflare mit Cloudflare Workers und R2. Synchronisiere Dateien über WebDAV oder speichere und durchsuche Lesezeichen lokal in der Browsererweiterung.

[Website](https://davflare.com/de/) · [Demo](https://davflare.com/de/demo/) · [Installationsanleitung](https://davflare.com/de/deploy/) · [Download](https://github.com/fanchenggang/Davflare/releases/latest)

**Anleitungen**　[R2 einrichten](https://davflare.com/de/guides/deploy-cloudflare-workers/) · [rclone verbinden](https://davflare.com/de/guides/webdav-server/) · [Obsidian synchronisieren](https://davflare.com/de/guides/obsidian-remotely-save/) · [Chrome- und Edge-Lesezeichen](https://davflare.com/de/guides/webdav-bookmark-sync/) · [WebDAV-Fehler](https://davflare.com/de/guides/webdav-errors/)

**Speicherkosten**　[R2-Kostenrechner](https://davflare.com/de/guides/r2-storage-costs/) · [R2 und Amazon S3 vergleichen](https://davflare.com/de/guides/r2-vs-s3/)

**Dateien mit KI organisieren**　[Zugriff auf einen Ordner begrenzen](https://davflare.com/de/ai-drive/) · [Umbenennung mit MCP oder CLI vorab prüfen](https://davflare.com/de/guides/ai-file-organization/)

## Schnellstart

Installiere Git und Node.js 24 und arbeite im Projektverzeichnis. Dateien bleiben im privaten Speicher deiner Wahl. Speicher und Anfragen können Kosten verursachen.

### Cloudflare Workers + R2

Aktiviere R2, binde den privaten Bucket als `BUCKET` ein und setze `WEBDAV_USERNAME` sowie `WEBDAV_PASSWORD` als Secrets. Prüfe nach der Anmeldung unter `/#/setup` die Funktionen und teste Upload und Download.

Standard ist Workers + R2. Bestehende Pages-Projekte und reine R2-Installationen bleiben unverändert. Für schnellere Suchen genügt optional D1. Schreiben weitere Tools direkt in den Bucket, kann ein Worker R2-Meldungen über Cloudflare Queues empfangen. [Optionalen Indexabgleich einrichten](docs/worker-index-sync.md)

[Installationsanleitung](https://davflare.com/de/guides/deploy-cloudflare-workers/) · [Cloudflare Workers](https://deploy.workers.cloudflare.com/?url=https://github.com/fanchenggang/Davflare)

### Cloudflare Pages

Prüfe den Build lokal mit diesen Befehlen. Passe Projekt- und Bucketnamen im Assistenten an und verwende `--apply` erst nach Prüfung.

```sh
npm ci
npm run deploy:guided -- --check-build --project=my-davflare --bucket=my-davflare
```

[Installationsanleitung](docs/self-host.md#cloudflare-pages)

### Docker + S3

Richte einen eigenen privaten Bucket und laut Anleitung `deployment/.env` ein. Teste `http://localhost:8080` vor der Freigabe über HTTPS.

[Installationsanleitung](https://davflare.com/de/guides/docker-s3/)

## Browsererweiterung

Entpacke die Standardversion `davflare-extension.zip` oder `davflare-bookmark-newtab.zip` für die neue Tabseite. Aktiviere unter `chrome://extensions/` den Entwicklermodus und lade den Ordner mit `manifest.json` als entpackte Erweiterung.

Wähle in den Einstellungen den lokalen Modus. Speichere eine öffentliche Seite mit `Alt+Shift+S` und finde sie mit `Alt+Shift+F`. Die Daten liegen in diesem Browserprofil. Exportiere vor der Deinstallation oder dem Löschen der Daten eine JSON-Sicherung.

[Browsererweiterung](extension/README.de.md) · [Datenschutz](docs/extension-privacy.de.md)

### Eigenständiges WebDAV

Gib die vollständige HTTPS-Basis an. `/webdav/` wird nicht ergänzt. Der Server muss Basic, MKCOL, ETags und bedingte Schreibvorgänge unterstützen. Nutze auf allen Geräten dasselbe Konto und denselben Ordner.

[Synchronisierung](https://davflare.com/de/guides/webdav-bookmark-sync/) · [rclone](https://davflare.com/de/guides/webdav-server/)

## Hilfe und Unterstützung

Prüfe bei Fehlern Adresse, Berechtigungen und Zugangsdaten. Veröffentliche keine privaten URLs, Dateinamen oder Schlüssel. Alle Funktionen sind kostenlos. Unterstützung ist freiwillig.

[Fehler melden](https://github.com/fanchenggang/Davflare/issues) · [Unterstützen](https://davflare.com/sponsor/?lang=de) · [MIT](https://github.com/fanchenggang/Davflare/blob/main/LICENSE)
