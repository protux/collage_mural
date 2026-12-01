# Mural: Fotocollagen im Browser

Fotos hineinziehen, Format wählen, fertig. Mural baut automatisch eine Collage mit
gleichmäßigen Fugen und lässt dich Rahmenfarbe, Rahmenbreite und Ecken einstellen.
Alles läuft lokal im Browser, es werden keine Fotos hochgeladen.

## Funktionen

- Drag & Drop oder Dateiauswahl, bis zu 40 Fotos
- Formate: quadratisch (1:1), Hochformat (4:5), Querformat (3:2)
- Automatisches Layout mit möglichst wenig Beschnitt, „Neu anordnen“ für Varianten
- Reihenfolge per Drag & Drop oder Pfeiltasten änderbar
- Pro Foto: festes Format (Original, 1:1, 4:5, 2:3, 9:16, 5:4, 3:2, 16:9), Zoom bis 3×
  (zwei Finger, Strg + Mausrad, Regler) und Ausschnitt per Ziehen oder Tastatur
- Falsch ausgerichtete Fotos lassen sich in 90°-Schritten drehen
- Wichtigkeit pro Foto: klein, normal, groß oder als Hauptfoto deutlich größer
- Rahmenfarbe: Klassisch (Weiß, Creme, Grau, Schwarz), passend zu den Fotos berechnet
  (hell, dunkel, Akzent), Palettenfarben aus den Fotos oder eine eigene Farbe
- Spitze oder abgerundete Ecken, Rahmenbreite einstellbar (bei vielen Fotos automatisch begrenzt)
- Export als JPEG oder PNG mit 1080, 2048 oder 4096 px
- Teilen über den System-Dialog (Smartphones, Windows, macOS) bzw. „Bild kopieren“ in
  die Zwischenablage, wo es keinen Teilen-Dialog gibt (z. B. Linux)
- Auf dem Smartphone bleibt die Vorschau beim Einstellen sichtbar
- Deutsch und Englisch
- [Datenschutzerklärung](datenschutz.html) (englische Übersetzung: [privacy.html](privacy.html))

## Entwicklung

```sh
npm ci
npm run dev        # Dev-Server
npm run check      # Format, Typen, Unit-Tests, Build
npm run test:e2e   # Playwright E2E-Tests (Chromium, Firefox, Telefon)
npm run test:e2e:all           # alle Browser inkl. Safari/iPhone, per Docker
```

Regeln für die Entwicklung stehen in [AGENTS.md](AGENTS.md), Architekturentscheidungen
in [docs/adr](docs/adr/README.md).

## Deployment

Bei jedem Push auf `main` testet und veröffentlicht der Workflow
`.github/workflows/deploy.yml` die App auf GitHub Pages. Einmalig nötig: In den
Repository-Einstellungen unter _Settings → Pages → Source_ „GitHub Actions“ wählen.
