# ADR 0001: Architekturentscheidungen dokumentieren

- Status: angenommen
- Datum: 2026-12-01

## Kontext

Das Projekt wird zu großen Teilen mit KI-Agenten entwickelt. Damit Mensch und Agent
nachvollziehen können, _warum_ etwas so gebaut ist, braucht es eine knappe,
versionierte Begründung der wichtigen Entscheidungen.

## Entscheidung

Wir dokumentieren Architekturentscheidungen als ADRs (Architecture Decision Records)
im Verzeichnis `docs/adr/`.

- Dateiname: `NNNN-kurzer-titel.md`, fortlaufend nummeriert.
- Aufbau: Status, Datum, Kontext, Entscheidung, Konsequenzen (optional: verworfene Alternativen).
- Status: `vorgeschlagen`, `angenommen`, `abgelöst durch ADR NNNN`, `verworfen`.
- Angenommene ADRs werden nicht inhaltlich umgeschrieben. Ändert sich eine
  Entscheidung, entsteht ein neuer ADR, der den alten ablöst.
- Sprache: Deutsch.

## Konsequenzen

- Neue Mitwirkende (und Agenten) lesen `docs/adr/` vor größeren Änderungen.
- Wer eine Entscheidung aus einem ADR bricht, muss einen neuen ADR schreiben.
