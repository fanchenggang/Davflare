# Davflare · Browsererweiterung

[English](README.md) · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · **Deutsch** · [Русский](README.ru.md)

← [Davflare](../README.de.md) · [Website](https://davflare.com/de/) · [Demo](https://davflare.com/de/demo/) · [Installationsanleitung](https://davflare.com/de/deploy/) · [Download](https://github.com/fanchenggang/Davflare/releases/latest)

## Installation und lokaler Test

Entpacke die Standardversion `davflare-extension.zip` oder `davflare-bookmark-newtab.zip` für die neue Tabseite. Aktiviere unter `chrome://extensions/` den Entwicklermodus und lade den Ordner mit `manifest.json` als entpackte Erweiterung.

Wähle in den Einstellungen den lokalen Modus. Speichere eine öffentliche Seite mit `Alt+Shift+S` und finde sie mit `Alt+Shift+F`. Die Daten liegen in diesem Browserprofil. Exportiere vor der Deinstallation oder dem Löschen der Daten eine JSON-Sicherung.

## Davflare

Aktiviere R2, binde den privaten Bucket als `BUCKET` ein und setze `WEBDAV_USERNAME` sowie `WEBDAV_PASSWORD` als Secrets. Prüfe nach der Anmeldung unter `/#/setup` die Funktionen und teste Upload und Download.

[Installationsanleitung](https://davflare.com/de/guides/deploy-cloudflare-workers/)

## Eigenständiges WebDAV

Gib die vollständige HTTPS-Basis an. `/webdav/` wird nicht ergänzt. Der Server muss Basic, MKCOL, ETags und bedingte Schreibvorgänge unterstützen. Nutze auf allen Geräten dasselbe Konto und denselben Ordner.

[Synchronisierung](https://davflare.com/de/guides/webdav-bookmark-sync/)

## Berechtigungen und Datenschutz

Die Erweiterung liest Tab-Adressen und Titel und prüft lokal den Speicherstatus. Für den Zugriff auf Chrome-Lesezeichen ist eine zusätzliche Freigabe nötig. Seitenleiste, Aufnahmen und Linkprüfungen verwenden freigegebene Websites. Entziehe Berechtigungen in Chrome. Der Entwickler erhält keine Analyse- oder Werbedaten. Daten werden weder verkauft noch für Werbung, Bonitätsprüfungen oder sachfremde Zwecke genutzt.

[Datenschutz](../docs/extension-privacy.de.md) · [Chrome Web Store](https://github.com/fanchenggang/Davflare/blob/extension-privacy/docs/extension-privacy.md)

## Hilfe und Unterstützung

Prüfe bei Fehlern Adresse, Berechtigungen und Zugangsdaten. Veröffentliche keine privaten URLs, Dateinamen oder Schlüssel. Alle Funktionen sind kostenlos. Unterstützung ist freiwillig.

[Fehler melden](https://github.com/fanchenggang/Davflare/issues) · [Unterstützen](https://davflare.com/sponsor/?lang=de) · [MIT](https://github.com/fanchenggang/Davflare/blob/main/LICENSE)
