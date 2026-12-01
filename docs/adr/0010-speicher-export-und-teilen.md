# ADR 0010: Speicherbudget, Export aus Originaldateien, Teilen und Kopieren

- Status: angenommen
- Datum: 2026-12-01
- Ersetzt in ADR 0004: „Beim Import werden Fotos auf maximal 4096 px verkleinert“ und
  „Vorschau und Export nutzen dieselbe Renderfunktion“ (präzisiert, siehe unten)

## Kontext

Das Review hat gezeigt: Handyfotos (4032×3024) lagen unter der Grenze von 4096 px und
wurden deshalb unverkleinert als Bitmap gehalten, je etwa 49 MB. 40 Fotos ergaben rund
2 GB, und alle wurden gleichzeitig dekodiert. iOS Safari beendet den Tab dabei.
Außerdem fehlte auf Desktop-Systemen ohne Teilen-Dialog (z. B. Linux) jede
Teilen-Möglichkeit, und auf iOS kann `navigator.share()` scheitern, wenn vorher zu
lange gerendert wurde.

## Entscheidung

1. **Import:** Höchstens 2 Fotos werden gleichzeitig dekodiert. Behalten werden nur
   eine Vorschau-Bitmap, ein Vorschaubild und eine 64-px-Farbstichprobe, außerdem
   die `File`-Referenz (dateigestützt, kostet kaum Speicher).
2. **Vorschau-Budget:** Alle Vorschau-Bitmaps zusammen haben höchstens etwa 48 Mio.
   Pixel (≈ 190 MB). Lange Kante pro Foto: `clamp(√(48M / n · 4/3), 1024, 2048)`.
3. **Export:** Hintergrund zeichnen, dann für jede Zelle **nacheinander** das
   Originalfoto in genau der Größe dekodieren, die die Zelle braucht (nie hochskaliert),
   zeichnen und sofort freigeben. Ist eine Datei nicht mehr lesbar, wird die
   Vorschau-Bitmap verwendet. Der Export-Canvas wird danach auf 0×0 gesetzt, damit
   Safari den Speicher freigibt.
4. Vorschau und Export teilen weiterhin denselben Zeichencode (`drawBackground`,
   `drawCell`). ADR 0004 gilt in diesem Sinne weiter.
5. **EXIF:** Kennt ein Browser `imageOrientation: "from-image"` nicht (TypeError), wird
   ohne die Option erneut dekodiert.
6. **Teilen:**
   - Mit Teilen-Dialog für Dateien (`navigator.canShare({ files })`, vor allem
     mobil): Button „Teilen“. Das gerenderte Bild wird zwischengespeichert. Lehnt der
     Browser ab, weil die Nutzeraktion abgelaufen ist (`NotAllowedError`), erscheint
     „Tippe noch einmal auf Teilen“, und der zweite Tipp teilt sofort. Ein
     geschlossener Dialog (`AbortError`) ist kein Fehler.
   - Ohne Teilen-Dialog, aber mit Bild-Zwischenablage: Button „Bild kopieren“. Er
     kopiert die Collage als PNG (die Zwischenablage nimmt nur PNG). Der Blob wird
     als Promise an `ClipboardItem` übergeben, damit der Aufruf noch innerhalb des
     Klicks passiert, wie Safari es verlangt.
   - Ohne beides wird der Button ausgeblendet. Herunterladen geht immer.

## Konsequenzen

- Bei 40 Handyfotos etwa 190 MB statt 2 GB, beim Dekodieren kurzzeitig zwei
  Originalbilder zusätzlich.
- Der Export ist gleich scharf oder schärfer als vorher, weil jedes Foto aus dem
  Original in Zielgröße kommt. Er dauert etwas länger (erneutes Dekodieren).
- Die Grenze von 40 Fotos (`MAX_IMAGES`) zählt laufende Importe mit, damit auch
  mehrere schnelle Drops sie nicht überschreiten.
