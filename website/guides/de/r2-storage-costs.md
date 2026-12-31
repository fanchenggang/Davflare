# Cloudflare R2 Kostenrechner und Freikontingent

Schätze die R2-Kosten und prüfe, wie viele Dateien in die 10 GB-Monate Gratisvolumen für Standard passen. Gib den Gesamtverbrauch aller Buckets je Speicherklasse vor Abzügen ein.

## Verbrauch eingeben

Verwende den Durchschnitt der täglichen Höchstwerte. Zwei Buckets mit 8 und 4 GB über den ganzen Monat ergeben 12 GB-Monate. Trage die Anzahl der Anfragen ein. LIST und PUT gehören zu A, GET und HEAD zu B.

[Kosten von R2 und S3 vergleichen](../r2-vs-s3/)

## Freimengen und Rundung

Standard enthält monatlich 10 GB-Monate, 1 Mio. A- und 10 Mio. B-Anfragen. Runde erst auf volle GB-Monate und Millionen auf und ziehe dann die Freimenge ab. Bei 1.000.001 Schreibvorgängen wird eine Million berechnet.

A und B kosten pro Million bei Standard 4,50 und 0,36 USD, bei Infrequent Access 9 und 0,90 USD plus 0,01 USD pro abgerufenem GB. Ausgehender Datenverkehr ist kostenlos. Bei Tarifwechsel oder Sondervertrag gilt die Rechnung.

[Offizielle R2-Preise](https://developers.cloudflare.com/r2/pricing/) · 2026-12-30

## Limit einstellen

Lege in den Einstellungen das Speicherlimit fest. Plane Reserven für andere Buckets und Uploads ein. Zusätzliche Schreibvorgänge über dem Limit scheitern, Lesen bleibt möglich. Anfragen, Workers-Kosten und externe Schreibvorgänge sind davon ausgenommen.

## Platz freigeben

Papierkorb, Vorschaubilder, gehostete Bilder, veröffentlichte Kopien und offene Uploads zählen mit. Prüfe vor dem Leeren, was du noch brauchst. Stoppe Uploads und kontrolliere offene Übertragungen vor einer Neuberechnung.

[Kosten und Methoden für Obsidian](../obsidian-sync-options/#step-3)
