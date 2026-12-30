# Alternative zu Obsidian Publish auf dem eigenen Server

Erstelle eine öffentliche Website mit Verweisen und Bildern aus ausgewählten Markdown-Dateien.

## Inhalte trennen

Liegen die Dateien noch auf deinem Gerät, [synchronisiere den Tresor über WebDAV](../obsidian-remotely-save/). Beim Veröffentlichen entsteht eine eigene öffentliche Kopie.

Lege zwei verlinkte Notizen und ein öffentliches Bild in `Public` ab.

Schreibe `[[Map]]` und `![](cover.png)` in getrennte Zeilen in `Start.md` und `[[Start]]` in `Map.md`. Lege `cover.png` neben den beiden Dateien ab.

Synchronisiere und vergleiche Inhalt und Zeitstempel.

## Domain festlegen

Binde die zusätzliche Domain an den Worker, setze `SITES_HOST=notes.example.com`, veröffentliche erneut und aktiviere Websites. Die Anmeldedomain bleibt separat.

## Auswahl prüfen

Wähle die Notizen, eine Dokumentationsseite, einen Pfadnamen und ein Design. Prüfe die Vorschau aller Bilder. Nicht ausgewählte Notizen erzeugen keine Seiten, aber Linktexte können Titel verraten.

Gib als Slug `field-notes` ein. Klappe die Liste auf. Sie sollte nur zwei Notizen und ein Bild enthalten. Prüfe die Zieladresse `https://notes.example.com/field-notes/` und ersetze die Beispieldomain durch deine eigene.

![Vorschau der beiden Notizen, des Titelbilds und der Zieladresse](../../../obsidian-publish-de.png)

## Aktualisieren

Teste im privaten Fenster Inhaltsverzeichnis, beide Notizen, Rückverweise und Bilder. Die Synchronisierung aktualisiert nur den Speicher. Veröffentliche Änderungen anschließend erneut.

## Umfang prüfen

Lass eine Testnotiz außerhalb der Auswahl. Ändere einen Satz in einer öffentlichen Notiz und vergleiche nach dem Abgleich Laufwerk und Webseite. Nach der erneuten Veröffentlichung sollte der neue Satz sichtbar sein und die Testnotiz im Verzeichnis fehlen.

## Warum fehlt eine Seite oder ein Bild in der Vorschau?

Bei der Ordnerauswahl zählen nur Markdown-Dateien direkt im Ordner. Wähle beide Notizen einzeln aus, prüfe die Groß- und Kleinschreibung von `cover.png` und synchronisiere das Bild in denselben Ordner. Öffne die Vorschau erneut und veröffentliche erst, wenn alle drei Einträge zu sehen sind.
