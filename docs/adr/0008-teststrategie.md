# ADR 0008: Teststrategie

- Status: angenommen, ergänzt durch ADR 0012
- Datum: 2026-12-01

## Kontext

Die wichtigste Logik (Layout, Farben, Geometrie) ist mathematisch und gut isoliert
testbar. Die UI ist klein, muss aber im echten Browser funktionieren (Drag & Drop,
Canvas, Export).

## Entscheidung

- **Schichten:**
  - `src/core/`: reine Funktionen ohne DOM und ohne Browser-APIs. Hier liegt die
    gesamte Fachlogik. Die Testabdeckung soll hier sehr hoch sein.
  - `src/render/`: Zeichnen auf einen Canvas-Context. Getestet wird mit einem
    aufzeichnenden Mock-Context.
  - `src/ui/`: DOM-Verdrahtung, möglichst dünn.
- **Unit-Tests** mit Vitest (`*.test.ts` neben dem Code). Für `core` gibt es auch
  Eigenschaftstests mit vielen zufälligen Eingaben (z. B. „Zellen überlappen nie“,
  „Zellen füllen die Fläche abzüglich Fugen exakt“).
- **End-to-End-Smoke-Test** mit Playwright gegen den Produktions-Build
  (`npm run test:e2e`): Bilder hochladen, Optionen wechseln, Export auslösen.
- CI (GitHub Actions) führt Typprüfung, Unit-Tests, Build und E2E-Tests vor jedem
  Deployment aus.

## Konsequenzen

- Fachlogik darf nicht in `src/ui/` landen, sonst ist sie schlecht testbar.
- Neue Funktionen in `core` kommen immer mit Tests.
