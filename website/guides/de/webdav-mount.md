# WebDAV mit rclone unter Windows und macOS einbinden

Öffne Dateien im Explorer oder Finder. Ein schreibgeschützter Test schützt den Bestand.

## Verbindung prüfen

[Konfiguriere rclone](../webdav-server/) und teste `rclone lsf davflare:`. Kläre [Verbindungsfehler](../webdav-errors/) vor der Treiberinstallation.

## Windows und WinFsp

Installiere WinFsp nach der [Anleitung](https://rclone.org/commands/rclone_mount/). Wähle einen freien Laufwerksbuchstaben und arbeite in derselben Sitzung wie der Explorer.

```powershell
rclone mount davflare: X: --read-only
```

## macOS und macFUSE

Nutze eine rclone-Version mit Mount-Unterstützung und macFUSE. Erstelle ein leeres Verzeichnis. Ist der Name vergeben, ändere ihn in beiden Befehlen.

```sh
mkdir "$HOME/Davflare-test" &&
  rclone mount davflare: "$HOME/Davflare-test" --read-only
```

## Prüfen und trennen

Lass das Terminal offen und vergleiche eine kleine Datei mit der Webkopie. Schließe die Datei und drücke im Terminal Strg+C. Das Laufwerk verschwindet, die Datei bleibt online.
