# ADR 0019: Fotos drehen

- Status: angenommen
- Datum: 2026-12-01
- Ergänzt: ADR 0018

## Kontext

Manche Fotos kommen falsch herum an, etwa wenn die Kamera die Ausrichtung nicht oder
falsch in die EXIF-Daten geschrieben hat. Die automatische EXIF-Auswertung (ADR 0004)
hilft dann nicht, man muss das Foto selbst drehen können.

## Entscheidung

1. **Vierteldrehungen:** Jede Foto-Anpassung (ADR 0018) bekommt `rotation` (0, 90, 180
   oder 270 Grad im Uhrzeigersinn). Im Foto-Bereich gibt es „Nach links drehen“ und „Nach
   rechts drehen“, auf der Tastatur `R` bzw. `Shift+R`.
2. **Nur beim Zeichnen drehen:** Das gespeicherte Bild (Vorschau-Bitmap, Original) bleibt
   unverändert. Layout, Format, Zoom, Fokus und Beschnitt rechnen mit dem _gedrehten_
   Foto (`rotatedSize`). Erst beim Zeichnen wird der Ausschnitt auf das gespeicherte Bild
   zurückgerechnet (`rotateRectToSource`) und mit einer Canvas-Transformation gedreht
   gezeichnet. Das kostet weder Speicher noch ein erneutes Dekodieren, und Vorschau und
   Export nutzen denselben Code.
3. **Der gewählte Ausschnitt dreht mit:** Der Fokuspunkt wird mitgedreht
   (`rotateFocus`). Das gewählte Motiv bleibt im Bild, Zoom und Format bleiben erhalten.
4. **Layout:** Bei Format „Original“ ändert eine Vierteldrehung das Seitenverhältnis, und
   die Collage wird neu angeordnet. Ein hochkant gedrehtes Foto bekommt eine hochkante
   Zelle.
5. **Vorschaubild:** Es wird per CSS mitgedreht (`transform`, über das CSSOM gesetzt und
   damit CSP-konform). Weil es ein quadratischer Ausschnitt der Mitte ist, ist das exakt.
6. **„Ausschnitt zurücksetzen“ und Doppelklick** setzen die Drehung nicht zurück. Sie
   korrigiert das Foto und gehört nicht zum Bildausschnitt.

## Konsequenzen

- Die Abbildungen sind reine Logik in `src/core/rotation.ts`, mit Eigenschaftstests
  (Rechtecke bleiben im Bild und behalten ihre Fläche, vier Drehungen ergeben die
  Ausgangslage).
- E2E-Tests prüfen Knöpfe, Tastatur, Layout, Vorschaubild, Ziehen nach dem Drehen und
  den Export in allen fünf Browserprofilen.
