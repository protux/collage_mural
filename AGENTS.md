# AGENTS.md: Regeln für die Entwicklung

Diese Datei richtet sich an KI-Agenten und Menschen, die an **sm_mural** arbeiten.
sm_mural ist eine reine Browser-App, die aus mehreren Fotos eine Collage baut.

## Vor dem Arbeiten lesen

1. `docs/adr/`: Alle Architekturentscheidungen. Brich keine davon stillschweigend.
   Wer eine Entscheidung ändern will, schreibt einen neuen ADR (siehe ADR 0001).
2. Diese Datei.

## Befehle

| Zweck                                              | Befehl                                    |
| -------------------------------------------------- | ----------------------------------------- |
| Abhängigkeiten installieren                        | `npm ci`                                  |
| Dev-Server                                         | `npm run dev`                             |
| Typprüfung                                         | `npm run typecheck`                       |
| Unit-Tests                                         | `npm test`                                |
| Unit-Tests mit Coverage                            | `npm run coverage`                        |
| Formatierung prüfen / anwenden                     | `npm run format:check` / `npm run format` |
| Produktions-Build                                  | `npm run build`                           |
| E2E-Tests (baut vorher)                            | `npm run test:e2e`                        |
| E2E in allen Browsern inkl. Safari/iPhone (Docker) | `npm run test:e2e:all`                    |
| Alles wie in der CI                                | `npm run check`                           |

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
- Logik, die die UI braucht (Import-Grenzen, Größenberechnung, Parsen von Werten),
  gehört trotzdem nach `core`, als reine Funktion mit Tests.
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

## Speicher und Fotos (ADR 0010)

- Nie Originalfotos als Bitmap im Zustand halten. Gehalten werden nur Vorschau-Bitmaps
  nach `previewEdge()`, das Vorschaubild, die Farbstichprobe und die `File`-Referenz.
- Export dekodiert die Originale nacheinander in Zielgröße und gibt sie sofort frei.
- Jede `ImageBitmap` wird mit `close()` freigegeben, jede Object-URL mit
  `revokeObjectURL`, auch auf Fehlerpfaden.

## Tests

- Unit-Tests liegen neben dem Code als `*.test.ts`.
- Jede Änderung in `core` kommt mit Tests. Für Layout und Farbe gibt es auch
  Eigenschaftstests (viele zufällige Eingaben, Invarianten prüfen). Diese Invarianten
  dürfen nicht abgeschwächt werden, nur damit Tests grün werden.
- Bugfix = erst ein Test, der den Bug zeigt, dann der Fix.
- Ein flaky Test ist ein Fehler (ADR 0016): Ursache finden (Race Condition in der App
  oder ein Test, der einen Zwischenzustand statt des Endzustands prüft) und beheben,
  nie einfach neu starten oder abschwächen.
- Zu jeder Funktion gehören Tests für Fehler- und Randfälle, nicht nur für den
  Normalfall (ADR 0012).
- E2E-Tests (`e2e/`) laufen gegen den Produktions-Build in Chromium, Firefox und auf
  einem Telefon (WebKit/iPhone in der CI). Importiere `test`/`expect` aus
  `e2e/helpers.ts`: Jeder Test scheitert dann bei Konsolenfehlern oder
  CSP-Verletzungen. Wer Fehler absichtlich provoziert, ruft `allowErrors()` auf.
- Testbilder werden im Test per Canvas erzeugt (auch mit EXIF-Ausrichtung), es
  werden keine Binärdateien eingecheckt.
- Zustand über `data-frame-color`, `data-layout`, `data-selected` und `data-cells` an
  der Vorschau prüfen, statt Pixel zu raten.
- Wer Positionen aus `data-cells` liest, um zu klicken, wartet vorher mit
  `previewIdle()`, bis kein Neuzeichnen mehr aussteht (`data-pending`). Sonst passen
  Position und gezeichnete Anordnung nach einer Änderung nicht zusammen. Die App selbst
  wertet Klicks gegen die _gezeichnete_ Anordnung aus.
- Seiten können durch Layout-Änderungen einmal scrollen (Foto-Bereich erscheint, Scroll
  Anchoring). Wer prüft, dass eine Eingabe _nicht_ scrollt, nimmt den Referenzwert erst
  nach `scrollSettled()`.
- Die Vorschau wird in einem Animation-Frame gezeichnet. Headless WebKit liefert diese
  manchmal nur etwa einmal pro Sekunde. Vor Pixel-Prüfungen deshalb mit
  `expectPreviewDrawn()` (macht `addPhotos()` automatisch) oder `expect.poll` auf den
  gezeichneten Zustand warten, nie nur auf Sichtbarkeit.
- Lokal fehlen für WebKit oft Systembibliotheken (z. B. Arch). `npm run test:e2e:all`
  nutzt deshalb das Playwright-Docker-Image. Dessen Version muss zur Version von
  `@playwright/test` in `package.json` passen.

## Datenschutzerklärung

- `datenschutz.html` ist maßgeblich, `privacy.html` ist die englische Übersetzung. Beide
  werden immer gemeinsam geändert.
- Jede Änderung, die beeinflusst, welche Daten verarbeitet, gespeichert oder übertragen
  werden, erfordert eine Anpassung beider Seiten und des Datums „Stand“. Beispiele:
  neue `localStorage`-Schlüssel, externe Ressourcen, Analyse, ein anderes Hosting.
- Aussagen über GitHub nur mit Beleg aus GitHubs eigener Dokumentation.

## CSS und CSP

- Media-Query-Blöcke, die Grundregeln überschreiben (Touch, mobile Toolbar), stehen
  **am Ende** von `styles.css`. Sonst gewinnt die später definierte Grundregel.
- Wegen der CSP (ADR 0014): keine `style`-Attribute per `setAttribute`, keine
  Inline-Skripte. Dynamische Styles über `element.style.*` setzen.

## Barrierefreiheit und UX

- Alles per Tastatur bedienbar. Optionen sind echte `<input>`/`<button>`-Elemente mit Label.
- Die Drop-Zone ist auch ein Datei-Auswahl-Button (Mobilgeräte haben kein Drag & Drop).
- Fokus sichtbar lassen. Kontraste mindestens WCAG AA.
- Mobil zuerst denken: Die App muss auf 360 px Breite ohne horizontales Scrollen
  benutzbar sein. Touch-Ziele mindestens 32 px, Hauptaktionen 44 px.
- Elemente, die Fokus haben können, nicht bei jeder Zustandsänderung neu bauen,
  sonst geht der Tastaturfokus verloren (nur bei echten Strukturänderungen neu rendern).
- Formularwerte immer aus dem Zustand setzen (`syncControls`), nie dem Browser
  vertrauen: Firefox stellt Werte nach einem Reload wieder her.

## Git

- Das Repository nutzt **SHA-256**-Objekt-IDs (ADR 0015). Actions und Werkzeuge, die
  mit Commits arbeiten, müssen das unterstützen (`actions/checkout` ab v6.0.3).
- Kleine, thematisch saubere Commits mit aussagekräftiger Nachricht (Englisch, Imperativ).
- `dist/`, `node_modules/`, Coverage- und Playwright-Reports werden nicht eingecheckt.
