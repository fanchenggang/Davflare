# Dateiverwaltung per MCP in Claude oder Cursor

Lass Beispieldateien auflisten und prüfe einen Vorschlag zur Ordnung vor jeder Änderung.

## Eigener Schlüssel

Aktiviere API-Schlüssel und MCP. Erstelle pro vertrauenswürdigem Client einen Schlüssel. Der Endpunkt lautet etwa `https://drive.example.com/mcp`. Nutze öffentliche Beispiele, auch Dateinamen können privat sein.

## Konfiguration übernehmen

Setze `DAVFLARE_API_KEY` in der Prozessumgebung und behalte die Referenz. Cursor nutzt `mcp.json`, Claude Desktop `claude_desktop_config.json` mit `mcp-remote`, Node.js und npx. Übernimm nur den Davflare-Eintrag. Prüfe nach dem Neustart `tools/list`.

[Claude / Cursor](https://github.com/fanchenggang/Davflare/tree/main/agents/examples/mcp-export)

## Zuerst lesen

Bitte um PDF-Pfade und Größen in Demo und einen Vorschlag nach Jahr. Vergleiche die Antwort im Browser. Prüfe Werkzeugaufrufe zum Verschieben, Löschen oder Teilen einzeln. Eine Anweisung erzwingt keine Berechtigungen.

## Verbindungsfehler

Prüfe Schalter, URL und Protokolle. Bei `401` muss der Prozess den Schlüssel lesen können. Widerrufe ihn bei der Außerbetriebnahme.
