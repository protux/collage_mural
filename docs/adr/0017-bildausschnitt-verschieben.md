# ADR 0017: Bildausschnitt verschieben (Fokuspunkt)

- Status: angenommen, ergänzt durch ADR 0018 (Tastaturbelegung)
- Datum: 2026-12-01
- Ergänzt: ADR 0004, ADR 0005

## Kontext

Fotos werden in ihre Zelle beschnitten (cover). Bisher war der Ausschnitt immer
zentriert, oft liegt das Motiv aber am Rand. Der Ausschnitt soll sich in der Vorschau
mit Maus, Finger und Tastatur verschieben lassen, und der Export soll genau den
gewählten Ausschnitt zeigen.

## Entscheidung

1. **Fokuspunkt statt Pixelversatz:** Pro Foto wird ein Punkt im Foto gespeichert
   (`{ x, y }`, je 0 bis 1), der möglichst in der Zellmitte liegen soll. Fehlt er, gilt
   die Mitte. Ändern sich Layout, Format oder Rahmenbreite, bleibt so das gewählte
   Motiv im Bild. Ein Pixelversatz würde dagegen bei jeder Zellgröße etwas anderes
   bedeuten.
2. **Begrenzung:** Der Ausschnitt bleibt immer im Foto. Nach jeder Bewegung wird der
   Fokus auf den erreichbaren Bereich begrenzt (`effectiveFocus`). Dadurch gibt es beim
   Zurückziehen keine „tote Zone“.
3. **Bedienung:**
   - Ziehen mit Pointer Events (Maus, Touch, Stift). Das Foto folgt dem Zeiger. Jede
     Bewegung wird relativ zum Startpunkt gerechnet, damit sich keine Rundungsfehler
     summieren.
   - Doppelklick bzw. Doppeltippen setzt den Ausschnitt zurück. Das wird selbst erkannt
     und funktioniert damit gleich für Maus und Touch.
   - Tastatur: Die Vorschau ist fokussierbar (`role="application"`). Pfeiltasten (mit
     Shift größere Schritte) verschieben das markierte Foto, Enter bzw. Shift+Enter
     wechselt es, Escape setzt zurück. Die Markierung wird nur gezeichnet, solange die
     Vorschau den Fokus hat, und nie exportiert.
4. **Touch:** Die Vorschau hat `touch-action: none`, damit Wischen auf einem Foto den
   Ausschnitt verschiebt statt die Seite zu scrollen oder zu zoomen. Auf dem Handy
   steht die Vorschau oben fest, gescrollt wird auf dem Rest der Seite.
   Langes Drücken löst keine Textauswahl und kein Kontextmenü aus.
5. **Export:** Der Export verwendet dieselben Fokuspunkte. Weil der Fokus relativ zum
   Foto ist, passt er auch zu den in Zielgröße neu dekodierten Originalen.
6. Fokuspunkte entfernter Fotos werden verworfen. Ein erneut hinzugefügtes Foto startet
   zentriert.

## Konsequenzen

- Die Geometrie (`coverSourceRect` mit Fokus, `effectiveFocus`, `panFocus`) ist reine
  Logik in `src/core/geometry.ts` und mit Eigenschaftstests abgedeckt.
- Wischen auf der Vorschau scrollt die Seite nicht mehr. Das ist gewollt und im Hinweis
  unter der Vorschau erklärt.
- E2E-Tests prüfen Maus, Tastatur, Export, echte Touch-Ereignisse (Chromium) und
  Touch-Pointer-Ereignisse in allen Browsern einschließlich WebKit/iPhone.
