# WebDAV-Fehler 401, 403, 404, 413 und 507 beheben

Eine lesende Verzeichnisabfrage grenzt Probleme mit Zugang, Pfad, Dateigröße und Speicherplatz ein.

## Adresse testen

Ersetze Host und Benutzer im curl-Befehl. Gib das Passwort auf Nachfrage ein. Ein Verzeichnis liefert meist `207 Multi-Status` und XML. Prüfe bei `200` mit HTML-Anmeldung die Route.

```sh
curl -i -u USERNAME -X PROPFIND -H "Depth: 0" https://drive.example.com/webdav/
```

## 401 oder 403

Prüfe bei `401` die Zugangsdaten und die Weitergabe von Authorization im Proxy. Bei `403` mit `WebDAV protocol is not enabled` müssen Benutzer und Passwort in der aktiven Umgebung gesetzt sein. Eine HTML-Sperrseite kann vom Proxy stammen.

## 404 oder leeres Verzeichnis

Prüfe WebDAV-Schalter, abschließenden Schrägstrich und Großschreibung ab dem Stammverzeichnis. Ein `404` im propstat einer `207`-Antwort kann nur eine fehlende Eigenschaft betreffen.

## 413 oder 507 beim Upload

Teste eine kleine Datei. Nutze bei `413` ab 100 MB den mehrteiligen Webupload, sonst prüfe das Proxy-Limit. Prüfe bei `507` [Speicher und offene Uploads](../r2-storage-costs/).
