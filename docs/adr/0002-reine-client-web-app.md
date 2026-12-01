# ADR 0002: Reine Client-Web-App ohne Backend

- Status: angenommen, ergänzt durch ADR 0014
- Datum: 2026-12-01

## Kontext

Nutzer:innen ziehen private Fotos in die App. Das Ergebnis soll als statische Seite
über GitHub Pages gehostet werden. GitHub Pages kann nur statische Dateien ausliefern.

## Entscheidung

Die App läuft vollständig im Browser:

- Keine Server-Komponente, keine API-Aufrufe, kein Tracking, keine externen CDNs
  zur Laufzeit (Schriften, Skripte usw. werden mitgebündelt oder System-Fonts genutzt).
- Fotos verlassen nie das Gerät. Sie werden mit `createImageBitmap` lokal dekodiert
  und nur im Speicher gehalten.
- Es wird nichts außer kleinen UI-Einstellungen (z. B. Sprache) im `localStorage`
  gespeichert. Fotos werden nicht persistiert.

## Konsequenzen

- Datenschutz ist ein Feature und kann in der UI so kommuniziert werden.
- Alle Rechenarbeit (Layout, Farbanalyse, Rendering, Export) muss im Browser
  performant genug sein, siehe ADR 0005 und ADR 0006.
- Nach einem Reload sind die Fotos weg. Das ist bewusst so gewollt.
