# ADR 0004: Rendering mit Canvas 2D, Export als PNG/JPEG und Teilen

- Status: angenommen, in Teilen ersetzt durch ADR 0010
- Datum: 2026-12-01

## Kontext

Vorschau und exportierte Datei müssen identisch aussehen. Die Collage hat ein festes
Seitenverhältnis, Bilder werden zugeschnitten (cover), Ecken sind wahlweise
abgerundet, Abstände und Rand haben eine wählbare Farbe.

## Entscheidung

- Vorschau und Export nutzen **dieselbe** Renderfunktion (`src/render/renderCollage.ts`)
  auf einem `CanvasRenderingContext2D`. Nur die Zielgröße unterscheidet sich.
- Alle Maße im Layout sind **relativ** (0..1 bzw. Anteil der kurzen Kante). Die
  Renderfunktion rechnet sie in Pixel um. Dadurch sieht der Export in jeder Größe
  aus wie die Vorschau.
- Formate (Seitenverhältnis Breite:Höhe):
  - Quadratisch 1:1
  - Hochformat 4:5
  - Querformat 3:2
- Export:
  - Dateiformat PNG oder JPEG (Qualität 0,92).
  - Lange Kante wählbar: 1080, 2048 oder 4096 Pixel.
  - Download per `canvas.toBlob` und temporärem `<a download>`.
  - Teilen per Web Share API (`navigator.share({ files })`), wenn
    `navigator.canShare({ files })` das erlaubt (vor allem mobil). Sonst wird der
    Teilen-Button ausgeblendet.
- Beim Import werden Fotos auf maximal 4096 px lange Kante verkleinert, damit
  viele große Handyfotos nicht den Speicher sprengen. Die EXIF-Ausrichtung wird
  über `createImageBitmap(..., { imageOrientation: "from-image" })` berücksichtigt.

## Konsequenzen

- Keine Abhängigkeit von DOM-zu-Bild-Bibliotheken.
- Die Renderfunktion ist reine Zeichenlogik und kann mit einem Mock-Context getestet
  werden. Die Geometrie wird separat und ohne Canvas getestet.
- 4096 px Export reicht für Social Media und Fotodrucke bis etwa 30 cm.
