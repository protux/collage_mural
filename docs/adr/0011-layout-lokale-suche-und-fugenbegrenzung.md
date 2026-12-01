# ADR 0011: Layout mit fugenbewusster Platzierung, lokaler Suche und Fugenbegrenzung

- Status: angenommen
- Datum: 2026-12-01
- Ergänzt: ADR 0005 (Schritte 2 bis 4 werden hiermit ersetzt)

## Kontext

Das Code-Review hat gezeigt, dass ADR 0005 bei vielen Fotos schlechte Ergebnisse liefert.
Bei 40 Fotos und 2 % Rahmen blieben von einzelnen Bildern nur 25 % sichtbar. Bei 6 %
Rahmen entstanden Streifen von wenigen Pixeln. Gründe:

1. Geteilt wurde nach dem Seitenverhältnis _ohne_ Fugen. Je mehr Fugen ein Teilbaum
   enthält, desto stärker weicht das ab, und es entsteht systematisch Beschnitt.
2. Reine Zufallssuche findet bei großem n kaum gute Bäume.
3. Bei vielen Bildern nehmen breite Fugen fast die halbe Kantenlänge ein.

## Entscheidung

1. **Fugenbewusste Platzierung:** Jeder Teilbaum beschreibt seine natürliche Breite
   als lineare Funktion der Höhe: `W(h) = α·h + β`. Ein Blatt hat `α = a, β = 0`.
   - `row`: `α = α₁ + α₂`, `β = β₁ + β₂ + g`.
   - `col`: Höhen addieren sich (`H(w) = (w − β)/α`) und werden zurückgerechnet.

   Ein Rechteck wird im Verhältnis der _idealen_ Kindgrößen geteilt. Passt das
   Gesamtformat, wird dadurch kein Bild beschnitten, auch nicht bei breiten Fugen.

2. **Suche:** 150 zufällige, formatgeführte Bäume. Die 6 besten werden per
   Hill-Climbing verbessert (60 + 12·n Schritte). Mögliche Schritte: Teilungsrichtung
   kippen, Teilungspunkt neu wählen oder Teilbaum neu erzeugen. Kandidaten werden über
   einen 32-Bit-Strukturhash dedupliziert.
3. **Bewertung:** mittlerer Beschnitt + 0,5 × maximaler Beschnitt
   - 0,8 × `max(0, ln(0,25 · fairer Anteil / kleinste Fläche))` + Strafe für Streifen.
     Die frühere Bedingung „größtes Bild höchstens 4× so groß wie das kleinste“ entfällt.
     Sie bestrafte bei wenigen Fotos sinnvolle Größenunterschiede (mehr Beschnitt) und
     verhinderte bei vielen Fotos winzige Bilder trotzdem nicht.
4. **Fugenbegrenzung:** Wirksame Fuge `g_eff = min(g, 0,25 / (√n + 1))`. Alle Fugen über
   eine Kante nehmen so höchstens ein Viertel ein. Bis etwa 10 Fotos greift die Grenze
   bei maximaler Rahmenbreite nicht. Die UI zeigt den wirksamen Wert an.
5. **Rahmenbreite ändern** platziert den bestehenden Baum neu, statt neu zu suchen.
   Das kostet unter 1 ms, und das Layout springt beim Ziehen am Regler nicht.

## Konsequenzen

Gemessen als ungünstigster Fall über je 30 Zufallsläufe (alle drei Formate). „Extrem“
bedeutet Seitenverhältnisse zwischen 0,3 und 3,3. Vorher-Werte stammen aus dem Review.

| Eingabe                    | sichtbarer Anteil           | kleinste Fläche / fairer Anteil |
| -------------------------- | --------------------------- | ------------------------------- |
| 20 realistische Fotos, 2 % | 0,94                        | 0,21                            |
| 40 realistische Fotos, 2 % | 0,63                        | 0,19                            |
| 40 realistische Fotos, 6 % | 0,65                        | 0,08                            |
| 40 extreme Fotos, 2 %      | 0,41 (vorher 0,25)          | 0,08                            |
| 40 extreme Fotos, 6 %      | 0,32 (vorher ≈ 0, Streifen) | 0,06 (vorher ≈ 0)               |

- Laufzeit bei 40 Fotos im Mittel etwa 45–65 ms am Desktop (maximal etwa 80 ms). Das passiert nur beim Hinzufügen,
  Umsortieren, Formatwechsel oder „Neu anordnen“, nicht beim Ziehen am Regler.
- Eigenschaftstests sichern Invarianten (keine Überlappung, keine Löcher, gleichmäßige
  Fugen) und Mindestqualität im gesamten UI-Bereich (bis 40 Fotos, bis 6 % Rahmen).
