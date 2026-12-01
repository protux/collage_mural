# ADR 0006: Berechnung passender Rahmenfarben

- Status: angenommen, ergänzt durch ADR 0013
- Datum: 2026-12-01

## Kontext

Neben festen Farben (Weiß, Schwarz usw.) soll die App eine Rahmenfarbe vorschlagen,
die „besonders gut“ zu den Fotos passt. Ein einfacher Durchschnitt aller Pixel ergibt
fast immer ein trübes Grau-Braun. Warme und kalte Töne heben sich gegenseitig auf.
Das Ergebnis ist eine Farbe, die in keinem Bild wirklich vorkommt.

Die Beispiele zeigen, was gut wirkt: dunkles Petrol bei Meer- und Surffotos, und eine
Palette aus Salbei, Rosé und Ocker bei Hochzeitsfotos. Das sind **dominante, aber
abgetönte** Farben aus den Bildern.

## Entscheidung

1. **Stichprobe:** Jedes Bild wird auf ca. 64×64 px verkleinert. Alle Pixel werden in
   den **OKLab**-Farbraum umgerechnet. OKLab ist wahrnehmungsgleichmäßig, Abstände
   entsprechen also ungefähr dem empfundenen Farbunterschied.
2. **Palette:** k-Means-Clustering (k = 6, k-means++-Initialisierung mit festem Seed)
   über alle Stichproben. Jedes Bild zählt gleich viel, unabhängig von seiner Größe.
   Ergebnis: bis zu 6 Palettenfarben mit Anteil (Population). Sehr ähnliche Cluster
   werden zusammengelegt.
3. **Vorschläge** (in OKLCH abgeleitet):
   - **Dominanter Farbton:** Cluster mit ähnlichem Farbton (Abstand unter 35°) bilden
     eine _Farbton-Familie_, z. B. mehrere Blautöne eines Meeresfotos. Die Familie mit
     der größten Summe aus Anteil × Buntheit gewinnt. Ihr Farbton ist der gewichtete
     zirkuläre Mittelwert. Ohne diese Gruppierung würde ein einzelner, kräftiger
     Sand-Cluster drei Blau-Cluster schlagen, obwohl Blau das Bild prägt.
   - **Hell abgestimmt:** dominanter Farbton, Helligkeit L = 0,94, Buntheit begrenzt
     auf 0,03. Ergibt ein getöntes Off-White.
   - **Dunkel abgestimmt:** dominanter Farbton, L = 0,24, Buntheit begrenzt auf 0,04.
     Ergibt ein getöntes Fast-Schwarz (wie das Petrol im Surf-Beispiel).
   - **Akzent:** Cluster mit dem höchsten Score aus Anteil^0,5 × Buntheit.
     Helligkeit auf 0,45 bis 0,75 und Buntheit auf höchstens 0,15 begrenzt, damit die Farbe nicht schreit.
   - Zusätzlich werden die Palettenfarben selbst als wählbare Swatches angezeigt.
4. Alle Farben werden auf den sRGB-Farbraum begrenzt (Gamut-Clipping über Reduktion
   der Buntheit) und als Hex-String ausgegeben.
5. Ist die Bildauswahl fast farblos (z. B. nur Schwarzweißfotos), sind die Vorschläge
   neutrale Grautöne.

Die Logik ist DOM-frei (`src/core/color.ts`, `src/core/palette.ts`) und arbeitet auf
rohen RGBA-Arrays. Nur das Auslesen der Pixel aus dem Bild passiert im Browser.

## Konsequenzen

- Vorschläge wirken „aus den Bildern gezogen“ und bleiben dezent genug für einen Rahmen.
- Deterministisch: dieselben Bilder ergeben dieselben Vorschläge.
- Die Berechnung läuft einmal pro Bildänderung. Bei 30 Bildern sind das ca. 120.000
  Pixel, k-Means mit wenigen Iterationen braucht dafür nur Millisekunden.

## Verworfene Alternativen

- **Arithmetischer Mittelwert in RGB:** trübe, siehe oben.
- **Häufigste Farbe (Histogramm):** wird oft vom Himmel oder einer weißen Wand dominiert.
- **Komplementärfarbe:** als Rahmen meist zu laut. Eventuell später als Option.
