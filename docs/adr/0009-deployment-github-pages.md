# ADR 0009: Deployment auf GitHub Pages per GitHub Actions

- Status: angenommen
- Datum: 2026-12-01

## Kontext

Die App soll als GitHub Pages gehostet werden. Die URL hat typischerweise die Form
`https://<user>.github.io/<repo>/`, liegt also in einem Unterpfad.

## Entscheidung

- Vite baut mit `base: "./"` (relative Pfade). Die App funktioniert so unter jedem
  Unterpfad und auch lokal per `vite preview`.
- Ein Workflow `.github/workflows/deploy.yml` läuft bei Push auf `main`: Installation
  per `npm ci`, dann Typprüfung, Unit-Tests, Build, E2E-Tests. Danach wird `dist/`
  mit `actions/upload-pages-artifact` und `actions/deploy-pages` veröffentlicht.
- In den Repository-Einstellungen muss unter _Pages_ als Quelle „GitHub Actions“
  gewählt sein.
- Kein Routing (Single Page ohne Unterseiten), daher ist kein `404.html`-Trick nötig.

## Konsequenzen

- Jedes Deployment ist getestet.
- Kein `gh-pages`-Branch nötig.
