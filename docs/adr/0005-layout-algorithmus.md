# ADR 0005: Layout-Algorithmus mit Guillotine-Bäumen und Zufallssuche

- Status: angenommen, in Teilen ersetzt durch ADR 0011
- Datum: 2026-12-01

## Kontext

Beliebig viele Fotos mit unterschiedlichen Seitenverhältnissen sollen eine Fläche mit
festem Seitenverhältnis lückenlos füllen, mit gleich breiten Abständen dazwischen,
wie in den Beispiel-Collagen (Zeilen und Spalten mit unterschiedlich großen Bildern).
Dabei soll möglichst wenig vom Bildinhalt weggeschnitten werden. Außerdem soll es per
Knopfdruck („Neu anordnen“) alternative Anordnungen geben. Die Reihenfolge der Bilder
legt die Nutzerin bzw. der Nutzer in der Bildliste fest.

## Entscheidung

Wir verwenden **Guillotine-Layouts** (Slicing Trees): Ein Binärbaum, dessen innere
Knoten die Fläche entweder nebeneinander (`row`) oder übereinander (`col`) teilen
und dessen Blätter die Bilder sind. Jedes Guillotine-Layout füllt ein Rechteck
lückenlos und hat überall gleich breite Fugen.

1. **Natürliches Seitenverhältnis** eines Baums, wenn kein Bild beschnitten wird:
   - Blatt: Seitenverhältnis des Bildes `a`.
   - `row`: `a = a_links + a_rechts`
   - `col`: `1/a = 1/a_oben + 1/a_unten`
2. **Aufteilen:** Ein Rechteck wird im Verhältnis der natürlichen Größen der Kinder
   geteilt (bei `row` nach Breite `a_l : a_r`, bei `col` nach Höhe `1/a_o : 1/a_u`),
   nachdem die Fugenbreite abgezogen wurde. Weicht das natürliche Seitenverhältnis
   vom Ziel ab, wird die Abweichung so auf alle Bilder verteilt, dass jedes Bild nur
   ein wenig beschnitten wird (Darstellung als cover).
3. **Suche:** Mit einem seeded Zufallsgenerator (mulberry32) werden viele Bäume
   erzeugt (Standard: 600). Die Blätter folgen immer der Reihenfolge der Bildliste
   (Lesereihenfolge), variiert werden Baumform und Teilungsrichtungen.
4. **Bewertung** (kleiner ist besser):
   - Beschnitt: flächengewichteter Anteil des Bildinhalts, der weggeschnitten wird.
   - Ausgewogenheit: Strafe, wenn das kleinste Bild viel kleiner ist als das größte
     (Verhältnis unter etwa 1:4).
   - Extreme Zellen: Strafe für sehr schmale Streifen.
5. **Neu anordnen:** Ein neuer Seed erzeugt einen neuen Kandidatensatz. Aus den besten
   Kandidaten wird einer zufällig gewählt, damit man nicht immer fast dieselbe
   Anordnung bekommt, die Qualität aber hoch bleibt. Die aktuelle Anordnung wird dabei
   ausgeschlossen (Option `avoid`), sofern es eine Alternative gibt. So verändert jeder
   Klick sichtbar etwas.

Der Algorithmus ist reine Logik ohne DOM (`src/core/layout.ts`) und deterministisch
für gleiche Eingaben und gleichen Seed.

## Konsequenzen

- Layouts wie in den Beispielen (Zeilen, Spalten, verschachtelt) sind abgedeckt.
- Nicht-Guillotine-Layouts (z. B. Windmühlen-Muster) sind nicht möglich. Das ist
  für Collagen dieser Art kein spürbarer Verlust.
- Laufzeit: O(Kandidaten · n). Bei 600 Kandidaten und 30 Bildern deutlich unter
  50 ms.
- Weil die Reihenfolge feststeht, kann der Beschnitt bei ungünstigen Reihenfolgen
  höher sein. Die Nutzerin bzw. der Nutzer kann dann die Reihenfolge ändern.

## Verworfene Alternativen

- **Justified Rows** (wie bei Google Fotos): einfach, aber nur Zeilen. Bei
  Hochformat-Collagen mit Querformat-Fotos und umgekehrt sieht das eintönig aus.
- **Feste Vorlagen** pro Bildanzahl: wenig flexibel und viel Pflegeaufwand.
- **Exakte Optimierung**: Der Suchraum wächst exponentiell, die Zufallssuche ist
  gut genug und schnell.
