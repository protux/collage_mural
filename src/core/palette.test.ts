import { describe, expect, it } from "vitest";
import { hexToRgb, oklabToOklch, oklchToOklab, rgbToOklab, type Rgb } from "./color";
import {
  dominantHue,
  extractPalette,
  kmeans,
  samplesToPoints,
  suggestFrameColors,
} from "./palette";

/** Builds an RGBA sample with `count` pixels of each colour. */
function sample(...parts: [Rgb, number][]): { data: Uint8ClampedArray } {
  const total = parts.reduce((s, [, n]) => s + n, 0);
  const data = new Uint8ClampedArray(total * 4);
  let i = 0;
  for (const [c, n] of parts)
    for (let k = 0; k < n; k++) {
      data.set([c.r, c.g, c.b, 255], i);
      i += 4;
    }
  return { data };
}

const lchOf = (hex: string) => oklabToOklch(rgbToOklab(hexToRgb(hex)));
const hueDistance = (a: number, b: number) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));

const TEAL: Rgb = { r: 20, g: 110, b: 120 };
const SAND: Rgb = { r: 200, g: 180, b: 140 };
const SKY: Rgb = { r: 190, g: 210, b: 225 };
const PINK: Rgb = { r: 230, g: 160, b: 150 };

describe("samplesToPoints", () => {
  it("gives each image the same total weight regardless of size", () => {
    const pts = samplesToPoints([sample([TEAL, 10]), sample([SAND, 1000])]);
    let w0 = 0;
    let w1 = 0;
    for (let j = 0; j < pts.length; j++) j < 10 ? (w0 += pts.w[j]!) : (w1 += pts.w[j]!);
    expect(w0).toBeCloseTo(1);
    expect(w1).toBeCloseTo(1);
  });

  it("skips transparent pixels", () => {
    const s = sample([TEAL, 4]);
    s.data[3] = 0;
    expect(samplesToPoints([s]).length).toBe(3);
  });
});

describe("kmeans", () => {
  it("finds well separated clusters", () => {
    const pts = samplesToPoints([sample([TEAL, 300], [SAND, 100])]);
    const { centers, weights } = kmeans(pts, 2);
    expect(centers).toHaveLength(2);
    const sorted = centers.map((c, i) => ({ c, w: weights[i]! })).sort((a, b) => b.w - a.w);
    expect(sorted[0]!.w).toBeCloseTo(0.75, 2);
    expect(sorted[0]!.c.L).toBeCloseTo(rgbToOklab(TEAL).L, 3);
  });

  it("handles fewer distinct colours than k", () => {
    const { centers } = kmeans(samplesToPoints([sample([TEAL, 50])]), 6);
    expect(centers.length).toBeGreaterThanOrEqual(1);
  });

  it("is deterministic", () => {
    const s = [sample([TEAL, 100], [SAND, 80], [SKY, 60], [PINK, 40])];
    expect(kmeans(samplesToPoints(s), 3, 5)).toEqual(kmeans(samplesToPoints(s), 3, 5));
  });

  it("returns nothing for empty input", () => {
    expect(kmeans(samplesToPoints([]), 3)).toEqual({ centers: [], weights: [] });
  });
});

describe("extractPalette", () => {
  it("returns dominant colours sorted by weight, summing to 1, without near duplicates", () => {
    const palette = extractPalette([
      sample([TEAL, 500], [SAND, 300], [SKY, 200]),
      sample([PINK, 100]),
    ]);
    expect(palette.length).toBeGreaterThanOrEqual(3);
    expect(palette.length).toBeLessThanOrEqual(6);
    expect(palette.reduce((s, p) => s + p.weight, 0)).toBeCloseTo(1, 6);
    for (let i = 1; i < palette.length; i++)
      expect(palette[i - 1]!.weight).toBeGreaterThanOrEqual(palette[i]!.weight);
    for (const p of palette) expect(p.hex).toMatch(/^#[0-9a-f]{6}$/);
  });
});

describe("suggestFrameColors", () => {
  it("suggests a tinted light and dark colour in the hue of the dominant colourful cluster", () => {
    const palette = extractPalette([sample([TEAL, 600], [SAND, 200], [SKY, 200])]);
    const s = suggestFrameColors(palette);
    const tealHue = oklabToOklch(rgbToOklab(TEAL)).h;
    const light = lchOf(s.light);
    const dark = lchOf(s.dark);
    expect(light.L).toBeGreaterThan(0.9);
    expect(dark.L).toBeLessThan(0.3);
    expect(light.C).toBeLessThanOrEqual(0.035);
    expect(dark.C).toBeLessThanOrEqual(0.045);
    expect(hueDistance(dark.h, tealHue)).toBeLessThan(15);
  });

  it("picks the dominant hue family even when it is split across several clusters", () => {
    // Three teal/blue shades (together 75 %) versus one more saturated sand colour (25 %).
    const palette = [
      { L: 0.35, C: 0.06, h: 215, weight: 0.25 },
      { L: 0.6, C: 0.06, h: 205, weight: 0.25 },
      { L: 0.8, C: 0.04, h: 210, weight: 0.25 },
      { L: 0.75, C: 0.12, h: 70, weight: 0.25 },
    ].map(({ weight, ...lch }) => ({ lab: oklchToOklab(lch), hex: "#000000", weight }));
    const dark = lchOf(suggestFrameColors(palette).dark);
    const light = lchOf(suggestFrameColors(palette).light);
    expect(hueDistance(dark.h, 210)).toBeLessThan(20);
    expect(hueDistance(light.h, 210)).toBeLessThan(20);
  });

  it("is not the muddy average of all colours", () => {
    // Complementary colours average to grey; the suggestion must stay colourful.
    const palette = extractPalette([
      sample([{ r: 30, g: 90, b: 200 }, 500]),
      sample([{ r: 220, g: 140, b: 40 }, 500]),
    ]);
    const accent = lchOf(suggestFrameColors(palette).accent);
    expect(accent.C).toBeGreaterThan(0.08);
  });

  it("keeps the accent in a moderate lightness and chroma range", () => {
    const palette = extractPalette([
      sample([{ r: 255, g: 0, b: 255 }, 100], [{ r: 255, g: 255, b: 0 }, 100]),
    ]);
    const accent = lchOf(suggestFrameColors(palette).accent);
    expect(accent.L).toBeGreaterThanOrEqual(0.44);
    expect(accent.L).toBeLessThanOrEqual(0.76);
    expect(accent.C).toBeLessThanOrEqual(0.155);
  });

  it("falls back to neutral greys for black and white photos", () => {
    const grey = (v: number): Rgb => ({ r: v, g: v, b: v });
    const s = suggestFrameColors(
      extractPalette([sample([grey(20), 100], [grey(128), 100], [grey(240), 100])]),
    );
    for (const hex of [s.light, s.dark, s.accent]) {
      const { r, g, b } = hexToRgb(hex);
      expect(r).toBe(g);
      expect(g).toBe(b);
    }
  });

  it("stays neutral for black and white photos with a small colourful detail", () => {
    const grey = (v: number): Rgb => ({ r: v, g: v, b: v });
    const s = suggestFrameColors(
      extractPalette([
        sample(
          [grey(30), 2000],
          [grey(128), 2000],
          [grey(230), 1900],
          [{ r: 200, g: 20, b: 20 }, 100],
        ),
      ]),
    );
    expect(lchOf(s.light).C).toBeLessThan(0.005);
    expect(lchOf(s.dark).C).toBeLessThan(0.005);
    // the red detail may still serve as accent
    expect(lchOf(s.accent).C).toBeGreaterThan(0.05);
  });

  it("treats hues across 0°/360° as one family", () => {
    const palette = [
      { L: 0.5, C: 0.1, h: 355, weight: 0.3 },
      { L: 0.6, C: 0.1, h: 8, weight: 0.3 },
      { L: 0.6, C: 0.12, h: 140, weight: 0.4 },
    ].map(({ weight, ...lch }) => ({ lab: oklchToOklab(lch), hex: "#000000", weight }));
    const h = dominantHue(palette.map((p) => ({ ...oklabToOklch(p.lab), weight: p.weight })))!.h;
    expect(hueDistance(h, 1.5)).toBeLessThan(10);
  });

  it("handles an empty palette", () => {
    expect(suggestFrameColors([])).toEqual({
      light: "#f2f2f2",
      dark: "#262626",
      accent: "#7a7a7a",
    });
  });
});
