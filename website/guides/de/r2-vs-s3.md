# Cloudflare R2 und Amazon S3 im Kostenvergleich

Vergleiche monatliche Kosten für Standard-Speicher, Anfragen und Downloads. Das Beispiel mit 100 GB kostet bei R2 je nach Tarif 1,35 oder 1,67 USD, bei S3 3,20 USD.

## Was kosten mehr Downloads?

Du speicherst 100 GB einen ganzen Monat lang. Dazu kommen 100.000 PUT/LIST- und eine Million GET/HEAD-Anfragen. Bei AWS sind noch 100 GB kostenloser Transfer verfügbar. Bei 20 GB Downloads berechnet S3 für Speicher 2,30 USD, für Schreibzugriffe 0,50 USD und für Lesezugriffe 0,40 USD.

Erhöhe die Downloads auf 300 GB. Für die 200 GB über dem Freibetrag kommen 18 USD hinzu. S3 kostet dann **21,20 USD**. Bei gleicher Anzahl von Anfragen bleibt R2 bei **1,35 oder 1,67 USD**. Ist das AWS-Kontingent schon aufgebraucht, trage als Rest 0 ein. S3 kostet dann **30,20 USD**.

## Welche Tarife gelten?

- **R2 Standard** enthält monatlich pro Konto 10 GB-Monate, eine Million Anfragen der Klasse A und zehn Millionen der Klasse B. R2 rundet den Speicher auf volle GB-Monate und die Anfragen je Klasse auf volle Millionen auf. Jede weitere Million kostet 4,50 USD für A und 0,36 USD für B. Direkter ausgehender Datenverkehr ist kostenlos.
- **S3 Standard** kostet in us-east-1 pro GB-Monat 0,023 USD. Je 1.000 Anfragen fallen 0,005 USD für PUT/LIST und 0,0004 USD für GET/HEAD an. Die monatlichen 100 GB kostenloser Internettransfer gelten gemeinsam für alle berechtigten AWS-Dienste und Regionen. Danach kostet die erste Preisstufe 0,09 USD pro GB.

## Welche Zahlen aus der Rechnung brauche ich?

Nutze die abgerechneten GB des jeweiligen Anbieters. Gleiche Zahlen können unterschiedliche Byte-Mengen bedeuten. S3 rechnet mit 1.073.741.824 Byte pro GB Speicher. R2 mittelt die täglichen Höchststände. Gib bei R2 den gesamten Monatsverbrauch vor Abzug der Freimenge ein. Prüfe bei AWS das Restkontingent. Die Rechnung nutzt die erste Preisstufe und lässt Guthaben, Steuern, Rechenleistung, CDN und Migration außen vor.

Für private Sicherungen zählen vor allem Speicher und Zugriffe. Nutze beim Bildhosting das nach dem Caching tatsächlich vom Ursprung übertragene Volumen. Plane beim Umzug von S3 den einmaligen ausgehenden Transfer separat ein.

[R2-Kostenrechner](../r2-storage-costs/) · [Private Cloud mit R2 einrichten](../deploy-cloudflare-workers/) · [S3 über Docker anbinden](../docker-s3/)

[Cloudflare R2](https://developers.cloudflare.com/r2/pricing/) · [Amazon S3](https://aws.amazon.com/s3/pricing/) · [AWS Data Transfer](https://aws.amazon.com/ec2/pricing/on-demand/) · 2026-12-31
