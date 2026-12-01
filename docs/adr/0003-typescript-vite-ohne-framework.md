# ADR 0003: TypeScript und Vite ohne UI-Framework

- Status: angenommen
- Datum: 2026-12-01

## Kontext

Die Oberfläche ist klein: Drop-Zone, Bildliste, ein paar Optionen, Vorschau, Export.
Die eigentliche Komplexität steckt in Layout-Algorithmus, Farbanalyse und Canvas-Rendering.

## Entscheidung

- Sprache: TypeScript im `strict`-Modus.
- Build-Tool und Dev-Server: Vite.
- Kein UI-Framework (kein React, Svelte, Vue). Die UI wird mit DOM-APIs gebaut.
  Der Zustand liegt in einem kleinen, zentralen Store (`src/ui/state.ts`), der bei
  Änderungen neu rendert.
- Tests: Vitest (siehe ADR 0008).
- Laufzeitabhängigkeiten: möglichst keine. Jede neue Laufzeitabhängigkeit braucht
  eine Begründung (im PR oder als ADR).

## Konsequenzen

- Kleines Bundle, schneller Start, wenig Wartung von Abhängigkeiten.
- Etwas mehr Handarbeit bei der UI. Wächst die UI deutlich, wird ein Framework per
  neuem ADR neu bewertet.

## Verworfene Alternativen

- React oder Svelte: angenehmer für große UIs, hier aber unnötiger Overhead.
