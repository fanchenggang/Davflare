# HamHome-Lesezeichen importieren

Übernimm einen JSON-Export oder lies den Synchronisierungsordner. Prüfe danach die Zusammenführung.

## Beide Bibliotheken sichern

Exportiere HamHome und vorhandene Davflare-Daten als JSON, um Notizen, Schlagwörter und Papierkorb zu behalten.

## Eine Quelle wählen

Wähle in der Bibliothek unter Mehr und Import die Datei `hamhome_bookmarks_*.json`. Alternativ lies den HamHome-Ordner auf demselben Speicher. Prüfe die folgenden Dateien. Der Import ändert die Quelle nicht.

`HamHomeSync/bookmarks/` · `meta.json` · `categories.json`

## Ergebnis prüfen

Notiere neue, zusammengeführte, übersprungene und fehlgeschlagene Einträge. Prüfe Unterordner und doppelte Links. Titel und Ordner bleiben, Schlagwörter und unterschiedliche Notizen werden kombiniert. Links nur im Papierkorb werden übersprungen.

## Abweichende Zahlen

Der Abgleich ignoriert manche Trackingparameter, behält aber `#`-Fragmente. Daher entstehen weniger neue Einträge. Arbeitsbereiche, Schnappschüsse und Tabregeln fehlen im Import. Sichere anschließend erneut als JSON.
