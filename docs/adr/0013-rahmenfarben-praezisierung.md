# ADR 0013: Rahmenfarben – Mindestanteil und stabile Palettenwahl

- Status: angenommen
- Datum: 2026-12-01
- Ergänzt: ADR 0006

## Kontext

1. Schwarzweißfotos mit einem kleinen bunten Detail (1,7 % Rot) ergaben einen rosa
   „hell abgestimmten“ Rahmen. ADR 0006 verlangt für fast farblose Bilder aber neutrale
   Töne.
2. Eine gewählte Palettenfarbe wurde als Position in der Palette gespeichert. Wurden
   Fotos entfernt, änderte sich die Palette, und der Rahmen sprang still auf Weiß.

## Entscheidung

1. Eine Farbton-Familie tönt die hellen und dunklen Vorschläge nur, wenn sie
   **mindestens 8 %** der Fotos ausmacht, sonst sind diese neutral grau. Der
   Akzent darf weiterhin aus einem kleinen bunten Detail kommen, denn genau dafür
   ist ein Akzent da.
2. Eine Palettenwahl speichert den **Farbwert** (`{ kind: "palette", hex }`). Verschwindet
   die Farbe nach einer Änderung der Fotos aus der Palette, wird die Wahl zur eigenen
   Farbe mit demselben Wert. Der Rahmen behält also seine Farbe, und die UI zeigt
   weiterhin eine Auswahl an.
3. Die eigene Farbe ist zusätzlich als Hex-Wert eingebbar. Das Label „Eigene Farbe“
   öffnet den System-Farbwähler.
