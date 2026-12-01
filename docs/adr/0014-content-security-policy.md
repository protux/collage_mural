# ADR 0014: Content Security Policy

- Status: angenommen
- Datum: 2026-12-01
- Ergänzt: ADR 0002

## Kontext

Die App verarbeitet private Fotos und lädt bewusst nichts nach (ADR 0002). Eine CSP
macht das überprüfbar und begrenzt den Schaden möglicher Injektionsfehler.
GitHub Pages erlaubt keine eigenen HTTP-Header, eine `<meta>`-CSP geht aber.

## Entscheidung

- Der Produktions-Build erhält per Vite-Plugin eine `<meta http-equiv="Content-Security-Policy">`:
  `default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:;
connect-src 'self'; base-uri 'none'; form-action 'none'; object-src 'none'`.
- Der Dev-Server bekommt sie nicht, weil Vite dort Inline-Styles injiziert.
- Folge für den Code: keine `style`-Attribute per `setAttribute` und keine
  Inline-Skripte. Dynamische Styles werden über das CSSOM gesetzt (`el.style.x = …`),
  was die CSP erlaubt.
- Die E2E-Tests laufen gegen den Build und scheitern bei jeder CSP-Verletzung
  (ADR 0012).

## Konsequenzen

- Ohne Änderung der CSP kann kein externes Skript, kein Tracking und kein Upload-Ziel
  eingebaut werden. Das ist gewollt.
- `frame-ancestors` geht per `<meta>` nicht. Einbetten in fremde Seiten bleibt also
  möglich, ist hier aber unkritisch.
