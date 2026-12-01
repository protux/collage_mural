# AGENTS.md: Regeln für die Entwicklung

Diese Datei richtet sich an KI-Agenten und Menschen, die an **sm_mural** arbeiten.
sm_mural ist eine reine Browser-App, die aus mehreren Fotos eine Collage baut.

## Vor dem Arbeiten lesen

1. `docs/adr/`: Alle Architekturentscheidungen. Brich keine davon stillschweigend.
   Wer eine Entscheidung ändern will, schreibt einen neuen ADR (siehe ADR 0001).
2. Diese Datei.

## Befehle

| Zweck                          | Befehl                                    |
| ------------------------------ | ----------------------------------------- |
| Abhängigkeiten installieren    | `npm ci`                                  |
| Dev-Server                     | `npm run dev`                             |
| Typprüfung                     | `npm run typecheck`                       |
| Unit-Tests                     | `npm test`                                |
| Unit-Tests mit Coverage        | `npm run coverage`                        |
| Formatierung prüfen / anwenden | `npm run format:check` / `npm run format` |
| Produktions-Build              | `npm run build`                           |
| E2E-Tests (baut vorher)        | `npm run test:e2e`                        |
| Alles wie in der CI            | `npm run check`                           |

**Definition of Done:** `npm run check` läuft grün. Bei UI-Änderungen läuft zusätzlich
`npm run test:e2e` grün.

## Architektur und Schichten

```
src/
  core/     Reine Fachlogik: Layout, Farben, Zufall, Formate. KEIN DOM, KEINE Browser-APIs.
  render/   Zeichnen der Collage auf einen CanvasRenderingContext2D.
  i18n/     Wörterbücher (de ist Referenz) und t()-Funktion.
  ui/       DOM-Verdrahtung, Zustand, Bildimport, Export. So dünn wie möglich.
  main.ts   Einstiegspunkt.
e2e/        Playwright-Tests gegen den Build.
docs/adr/   Architekturentscheidungen.
```

- Abhängigkeiten zeigen nur nach innen: `ui -> render -> core`, `ui -> i18n`.
  `core` importiert nichts aus den anderen Schichten.
- Fachlogik gehört nach `core`, auch wenn sie nur von der UI gebraucht wird.
  Was in `ui` landet, ist schwer zu testen.
- Geometrie ist im Layout **relativ** (0..1). Pixel gibt es erst im Renderer.
- Zufall nur über den seeded RNG aus `src/core/random.ts`, nie `Math.random()` in
  `core`. Gleiche Eingabe und gleicher Seed müssen dasselbe Ergebnis liefern.

## Code-Regeln

- TypeScript `strict`. Kein `any`, kein `@ts-ignore`. `as`-Casts nur an
  Systemgrenzen (DOM-Abfragen) und dann mit Prüfung.
- Keine neuen **Laufzeit**-Abhängigkeiten ohne Begründung (ADR 0003).
  Dev-Abhängigkeiten sind ok, wenn sie klar nützen.
- Keine Netzwerkzugriffe zur Laufzeit, keine externen CDNs, kein Tracking (ADR 0002).
  Fotos verlassen nie den Browser.
- Kleine, reine Funktionen. Exportierte Funktionen in `core` bekommen einen kurzen
  JSDoc-Kommentar, wenn der Name nicht alles sagt.
- Formatierung mit Prettier. Nicht manuell gegen Prettier formatieren.
- Benennung: Code und Bezeichner auf Englisch. ADRs und Doku auf Deutsch.
  UI-Texte nur über i18n.

## UI-Texte und i18n

- Jeder sichtbare Text kommt aus `src/i18n/de.ts` und `src/i18n/en.ts`.
- Neue Schlüssel zuerst in `de.ts` anlegen. Der Typ erzwingt sie dann in `en.ts`.
- Statisches HTML: `data-i18n="key"` (Text), `data-i18n-aria="key"` (aria-label),
  `data-i18n-title="key"` (title).

## Tests

- Unit-Tests liegen neben dem Code als `*.test.ts`.
- Jede Änderung in `core` kommt mit Tests. Für Layout und Farbe gibt es auch
  Eigenschaftstests (viele zufällige Eingaben, Invarianten prüfen). Diese Invarianten
  dürfen nicht abgeschwächt werden, nur damit Tests grün werden.
- Bugfix = erst ein Test, der den Bug zeigt, dann der Fix.
- E2E-Tests (`e2e/`) prüfen nur die Hauptabläufe. Testbilder werden im Test
  per Canvas erzeugt, es werden keine Binärdateien eingecheckt.

## Barrierefreiheit und UX

- Alles per Tastatur bedienbar. Optionen sind echte `<input>`/`<button>`-Elemente mit Label.
- Die Drop-Zone ist auch ein Datei-Auswahl-Button (Mobilgeräte haben kein Drag & Drop).
- Fokus sichtbar lassen. Kontraste mindestens WCAG AA.
- Mobil zuerst denken: Die App muss auf 360 px Breite benutzbar sein.

## Git

- Kleine, thematisch saubere Commits mit aussagekräftiger Nachricht (Englisch, Imperativ).
- `dist/`, `node_modules/`, Coverage- und Playwright-Reports werden nicht eingecheckt.
