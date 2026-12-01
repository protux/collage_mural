# ADR 0016: Flaky Tests lassen die Pipeline scheitern

- Status: angenommen
- Datum: 2026-12-01
- Ergänzt: ADR 0012

## Kontext

Die CI wiederholte fehlgeschlagene Playwright-Tests einmal (`retries: 1`). Ein Test,
der erst im zweiten Versuch bestand, galt als „flaky“, und die Pipeline blieb grün.
So blieb ein echter Fehler unbemerkt: Bei überlappenden Importen verschwand der
Hinweis auf die Grenze von 40 Fotos. Der Test fiel nur sporadisch durch, und die grüne
Pipeline verdeckte das.

## Entscheidung

- `failOnFlakyTests: true`: Ein Test, der nur in der Wiederholung besteht, lässt den
  Lauf scheitern.
- Die Wiederholung in der CI bleibt (`retries: 1`). Sie zeigt im Bericht, ob ein
  Fehler reproduzierbar ist („failed“) oder sporadisch („flaky“). Das hilft bei der
  Analyse, ändert aber nichts am roten Ergebnis.
- Ein flaky Test wird untersucht, nicht wiederholt gestartet. Ursache ist entweder ein
  Bug in der App (wie hier eine Race Condition) oder ein Test, der nicht
  deterministisch prüft (z. B. Zwischenzustände statt des Endzustands). Beides wird
  behoben, der Test wird nicht abgeschwächt.

## Konsequenzen

- Die Pipeline wird öfter rot. Dafür heißt grün wirklich grün.
- Bei einem roten Lauf liegt der Playwright-Bericht als Artefakt bei.
