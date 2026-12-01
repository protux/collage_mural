# ADR 0012: Teststrategie – Browsermatrix, Fehlerpfade, ehrliche Coverage

- Status: angenommen, ergänzt durch ADR 0016
- Datum: 2026-12-01
- Ergänzt: ADR 0008

## Kontext

Das Review hat gezeigt, dass mehrere Fehler nur in bestimmten Browsern oder auf
Fehlerpfaden auftreten: Firefox stellt Formularwerte wieder her, Tastaturfokus ging
verloren, ein Doppel-Import überschritt die Grenze. Die E2E-Tests liefen nur in
Chromium, und die Coverage-Zahl von 98 % schloss `src/ui` aus.

## Entscheidung

1. **Browsermatrix (Playwright):** Chromium, Firefox und ein Android-Telefon laufen
   überall. WebKit und ein iPhone laufen in der CI (Ubuntu). Lokal laufen sie nur mit
   `PW_WEBKIT=1`, weil Playwright-WebKit Systembibliotheken braucht, die z. B. auf Arch
   Linux fehlen.
2. **Kein stiller Fehler:** Jeder E2E-Test scheitert bei Konsolenfehlern, unbehandelten
   Exceptions oder CSP-Verletzungen. Tests, die Fehler absichtlich auslösen, rufen
   `allowErrors()` auf.
3. **Fehlerpfade sind Pflicht:** Für jede Funktion gibt es neben dem Normalfall Tests
   für ihre Fehler- und Randfälle. Beispiele: Export scheitert, Teilen wird abgelehnt
   oder abgebrochen, Grenze von 40 Fotos auch bei parallelen Importen, defekte und
   fremde Dateien, gesperrter `localStorage`, EXIF-Ausrichtung, übergroße Bilder,
   Tastaturbedienung, Formular-Wiederherstellung nach einem Reload.
4. **Eigenschaftstests decken den UI-Wertebereich ab**, nicht nur einen bequemen
   Ausschnitt. Für das Layout: bis 40 Fotos, bis 6 % Rahmen, mit Mindestqualität.
5. **Ehrliche Coverage:** `npm run coverage` misst alle Schichten. `src/ui` wird
   hauptsächlich durch Playwright abgedeckt, was diese Zahl nicht enthält. Fachlogik
   wandert deshalb bevorzugt nach `src/core` (z. B. `planImport`, `parseChoice`,
   `previewEdge`, `exportDecodeSize`).
6. **Test-Hooks:** Die Vorschau trägt `data-frame-color` und `data-layout` (kanonische
   Layout-Signatur), damit Tests Zustand prüfen können, ohne Pixel zu raten.

## Konsequenzen

- E2E-Laufzeit lokal etwa 25 s, in der CI mit WebKit länger.
- WebKit-spezifische Fehler fallen lokal (Arch) erst in der CI auf.
