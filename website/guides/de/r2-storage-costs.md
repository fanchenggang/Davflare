# R2-Kosten und Speichergrenzen

Schätze den Verbrauch und prüfe, warum der belegte Speicher nach dem Löschen gleich bleiben kann.

## Kontoverbrauch

Prüfe die aktuellen Standard-Freimengen für Speicher, Schreib- und Listenanfragen der Klasse A sowie Leseanfragen der Klasse B. Zwei Buckets mit 8 und 4 GB über einen ganzen Monat ergeben zusammen etwa 12 GB-Monate.

[Cloudflare R2](https://developers.cloudflare.com/r2/pricing/)

## Limit einstellen

Lege in den Einstellungen das Speicherlimit fest. Plane Reserven für andere Buckets und Uploads ein. Zusätzliche Schreibvorgänge über dem Limit scheitern, Lesen bleibt möglich. Anfragen, Workers-Kosten und externe Schreibvorgänge sind davon ausgenommen.

## Platz freigeben

Papierkorb, Vorschaubilder, gehostete Bilder, veröffentlichte Kopien und offene Uploads zählen mit. Prüfe vor dem Leeren, was du noch brauchst. Stoppe Uploads und kontrolliere offene Übertragungen vor einer Neuberechnung.
