# ADR 0018: Festes Format und Zoom pro Foto

- Status: angenommen
- Datum: 2026-12-01
- Ergänzt: ADR 0005, ADR 0011, ADR 0017 (Tastaturbelegung geändert, siehe unten)

## Kontext

Fotos sollen sich enger und in anderem Format zuschneiden lassen, z. B. ein hochkanter
Ausschnitt aus einem Querformat-Foto. Gewünscht sind feste Seitenverhältnisse, weil
sie in einer Collage ruhiger wirken als frei gezogene Rahmen. Verglichen wurden drei
Varianten: nur Format (A), Format plus Zoom (B) und ein eigener Zuschneide-Editor (C).
Gewählt ist B. Falls B sich nicht intuitiv anfühlt, kann C später folgen.

## Entscheidung

1. **Anpassung pro Foto:** `{ aspect, zoom, focus }`. Fehlt sie, gilt Original, Zoom 1
   und die Mitte.
2. **Feste Formate:** Original, 1:1, 4:5, 2:3, 9:16, 5:4, 3:2, 16:9. Das Layout rechnet
   mit dem gewählten Seitenverhältnis statt mit dem des Fotos. Das Foto bekommt dadurch
   eine passend geformte Zelle, und welcher Teil des Fotos zu sehen ist, wählt man wie
   bisher per Ziehen (ADR 0017). Eine Formatänderung ordnet die Collage neu an.
3. **Zoom 1× bis 3×:** Das sichtbare Fenster schrumpft um den Zoomfaktor. Beim Zoomen
   bleibt der Fotopunkt unter Mauszeiger bzw. zwischen den Fingern stehen (`zoomAt`). Über
   3× werden typische Handyfotos auch im Export sichtbar weich.
4. **Bedienung:**
   - Klick oder Tippen auf ein Foto wählt es aus. Es bekommt einen Ring, und ein
     **Foto-Bereich** erscheint mit Format-Auswahl, Zoom-Regler und „Ausschnitt
     zurücksetzen“. Klick auf den Rahmen, ✕ oder Escape beendet die Auswahl.
   - Zoomen direkt in der Vorschau: zwei Finger (Pointer Events), Strg + Mausrad, das
     auch Trackpad-Pinch in Chrome, Edge und Firefox abdeckt, sowie Safaris
     Gesture-Events. Ein normales Mausrad scrollt weiter die Seite.
   - Doppelklick bzw. Doppeltippen setzt Zoom und Ausschnitt zurück, das Format bleibt.
   - Tastatur (ändert ADR 0017): Pfeiltasten verschieben, `+`/`-` zoomen, `0` setzt
     zurück, Enter/Shift+Enter wechseln das Foto, **Escape beendet die Auswahl** (vorher:
     zurücksetzen). Escape bedeutet sonst überall „schließen“.
5. **Platz für den Foto-Bereich:** Auf breiten Bildschirmen steht er oben in der linken
   Spalte und bleibt beim Scrollen sichtbar. Die Vorschau ändert dabei nie ihre Größe.
   Ein erster Ansatz, der die Vorschau verkleinerte, ließ das Foto beim Zoomen unter dem
   Mauszeiger wegrutschen. Auf Telefonen steht er unter der festen Vorschau und wird beim
   Auswählen ins Bild gescrollt (ohne Animation bei „Bewegung reduzieren“).
6. **Export:** Er nutzt dieselben Anpassungen und dekodiert das Original für gezoomte
   Fotos entsprechend größer (`exportDecodeSize(..., zoom)`, nie hochskaliert).

## Konsequenzen

- Bei sehr wenigen Fotos kann das Layout ein gewähltes Format nicht immer einhalten. Ein
  2:3- und ein 3:2-Foto in einer quadratischen Collage werden in jeder Anordnung gleich
  stark beschnitten. Ab etwa drei Fotos findet die Suche in der Regel passende Zellen.
  Eine stärkere Gewichtung festgelegter Formate in der Bewertung ist eine mögliche
  Erweiterung.
- Die Farbvorschläge berücksichtigen weiterhin das ganze Foto, nicht nur den sichtbaren
  Teil.
- Die Geometrie ist reine Logik mit Eigenschaftstests (`src/core/adjust.ts`,
  `src/core/geometry.ts`). E2E-Tests decken Auswahl, Format, Regler, Tastatur, Strg+Mausrad,
  Pinch (echte Touch-Ereignisse in Chromium, Touch-Pointer in allen Browsern) und den
  Export in allen fünf Browserprofilen ab.
