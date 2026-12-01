# ADR 0020: Wichtigkeitsstufen pro Foto (Hauptfoto)

- Status: angenommen
- Datum: 2026-12-01
- Ergänzt: ADR 0011, ADR 0018

## Kontext

Bisher strebt das Layout ungefähr gleich große Fotos an. Collagen wirken aber oft
gerade durch ein großes Hauptfoto mit kleineren Fotos drumherum. Gewünscht ist, einzelne
Fotos etwas größer oder kleiner zu machen, bis hin zu einem Hauptfoto.

Verworfen wurde, die Fugen zwischen Fotos per Hand zu verschieben. Jede Änderung an
Format, Rahmen oder Fotos würde die Anordnung neu berechnen, und die Handarbeit wäre
verloren. Außerdem werden die Nachbarn dabei stärker beschnitten, und dünne Fugen sind
auf dem Telefon kaum zu treffen.

## Entscheidung

1. **Vier feste Stufen** pro Foto: Klein (Zielfläche 0,5×), Normal (1×), Groß (2×) und
   Hauptfoto (3,5×), jeweils relativ zu einem normalen Foto. Sie werden im Foto-Bereich
   gewählt. Die Vorschaubilder zeigen die Stufe als −, + bzw. ★.
2. **Nur ein Hauptfoto:** Wird ein anderes Foto zum Hauptfoto, wird das bisherige
   wieder normal (`withSize`).
3. **Bewertung:** Jedes Foto hat eine Zielfläche (Gesamtfläche × eigenes Gewicht ÷
   Summe der Gewichte). Daraus entstehen zwei Anteile:
   - Der Schutz vor zu kleinen Fotos aus ADR 0011 bezieht sich auf diese Zielfläche.
     Sind alle Fotos normal, ist die Bewertung **exakt** die bisherige. Ein
     Eigenschaftstest stellt das sicher, bestehende Collagen ändern sich also nicht.
   - Ein Größenanteil zieht Fotos mit Stufe ≠ Normal zu ihrem Ziel. Er wirkt nur in der
     Richtung der Stufe: „Klein“ wird nie vergrößert. „Groß“ und das Hauptfoto werden
     voll nach oben gezogen und oberhalb des Ziels nur schwach (35 %) gebremst.

   Der erste Entwurf zog in beide Richtungen voll. Dabei machte „Klein“ ein Foto, das
   schon klein war, sogar _größer_. Ein E2E-Test hat das aufgedeckt.

4. **Suche:** Die zufälligen Startbäume teilen die Fläche nach Gewicht statt nach Anzahl
   auf. Ohne Gewichte verhält sich alles wie zuvor, einschließlich derselben Zufallsfolge.
5. **Die Reihenfolge der Fotos bleibt fest** (ADR 0005). Sie ist über die Vorschaubilder
   steuerbar, und eine automatische Umordnung würde diese Steuerung still entwerten. Eine
   Option „automatisch anordnen“, die die Suche Fotos tauschen lässt, ist ein möglicher
   eigener, späterer Schritt mit eigenem ADR, denn sie verändert ADR 0005.

## Konsequenzen

Gemessen (Fläche relativ zum Mittel der übrigen Fotos, je 60 Zufallsläufe, realistische
Seitenverhältnisse, alle drei Formate):

| Stufe (Ziel)     | 4–8 Fotos: Median (p10–p90) | 9–20 Fotos: Median (p10–p90) |
| ---------------- | --------------------------- | ---------------------------- |
| Klein (0,5×)     | 0,36 (0,17–0,50)            | 0,38 (0,25–0,50)             |
| Groß (2×)        | 2,18 (1,55–4,99)            | 2,19 (1,78–3,10)             |
| Hauptfoto (3,5×) | 3,40 (1,77–9,60)            | 3,74 (2,91–4,84)             |

- Die Stufen sind Richtwerte, keine exakten Größen. Das sagt auch der Hinweis im
  Foto-Bereich. Bei wenigen Fotos lässt die Geometrie wenig Wahl, dann wird ein
  großes Foto manchmal deutlich größer als sein Ziel.
- Der Beschnitt bleibt gering: Im ungünstigsten Fall waren noch 76 % jedes Fotos
  sichtbar. Die Laufzeit stieg nicht nennenswert (höchstens 23 ms bei 20 Fotos).
- Eine Stufenänderung ordnet die Collage neu an, wie Format und Drehung.
- Getestet wird mit statistischen Eigenschaftstests (Median und Anteil der Läufe), dem
  Test „alle normal = exakt die alte Bewertung“, Richtungstests für die Größenwirkung
  und E2E-Tests über den Test-Hook `data-cells` in allen fünf Browserprofilen.
