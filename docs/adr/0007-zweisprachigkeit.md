# ADR 0007: Zweisprachige Oberfläche (Deutsch und Englisch)

- Status: angenommen
- Datum: 2026-12-01

## Kontext

Die UI soll auf Deutsch und Englisch verfügbar und umschaltbar sein.

## Entscheidung

- Eigene, sehr kleine i18n-Lösung ohne Bibliothek (`src/i18n/`).
- Texte liegen in typisierten Wörterbüchern (`de.ts`, `en.ts`). Das deutsche
  Wörterbuch ist die Referenz. Der Typ des englischen Wörterbuchs wird daraus
  abgeleitet, sodass fehlende Schlüssel ein Compilerfehler sind.
- Startsprache: gespeicherte Wahl aus `localStorage`, sonst `navigator.languages`
  (Deutsch, wenn ein Eintrag mit `de` beginnt, sonst Englisch).
- Statische Texte im HTML werden über `data-i18n="schlüssel"` gesetzt, dynamische
  über `t("schlüssel")`. `<html lang>` wird mitgeführt.

## Konsequenzen

- Keine Abhängigkeit und volle Typsicherheit.
- Pluralformen werden bei Bedarf als eigene Schlüssel bzw. kleine Funktionen gelöst.
