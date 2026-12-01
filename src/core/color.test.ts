import { describe, expect, it } from "vitest";
import {
  deltaE,
  hexToRgb,
  oklabToOklch,
  oklabToRgbUnclamped,
  oklchToHex,
  oklchToOklab,
  oklchToRgb,
  relativeLuminance,
  rgbToHex,
  rgbToOklab,
} from "./color";
import { createRng } from "./random";

describe("OKLab", () => {
  it("maps white and black to L=1 and L=0", () => {
    const white = rgbToOklab({ r: 255, g: 255, b: 255 });
    expect(white.L).toBeCloseTo(1, 4);
    expect(Math.hypot(white.a, white.b)).toBeLessThan(1e-4);
    expect(rgbToOklab({ r: 0, g: 0, b: 0 }).L).toBeCloseTo(0, 6);
  });

  it("matches reference values for sRGB red", () => {
    const red = rgbToOklab({ r: 255, g: 0, b: 0 });
    expect(red.L).toBeCloseTo(0.628, 3);
    expect(red.a).toBeCloseTo(0.2249, 3);
    expect(red.b).toBeCloseTo(0.1258, 3);
  });

  it("round-trips random colours", () => {
    const rng = createRng(1);
    for (let i = 0; i < 500; i++) {
      const c = {
        r: Math.floor(rng() * 256),
        g: Math.floor(rng() * 256),
        b: Math.floor(rng() * 256),
      };
      const back = oklabToRgbUnclamped(rgbToOklab(c));
      expect(back.r).toBeCloseTo(c.r, 3);
      expect(back.g).toBeCloseTo(c.g, 3);
      expect(back.b).toBeCloseTo(c.b, 3);
      const lab = rgbToOklab(c);
      const lab2 = oklchToOklab(oklabToOklch(lab));
      expect(deltaE(lab, lab2)).toBeLessThan(1e-9);
    }
  });
});

describe("oklchToRgb", () => {
  it("clips out-of-gamut colours by reducing chroma, keeping lightness", () => {
    const rgb = oklchToRgb({ L: 0.9, C: 0.4, h: 260 });
    for (const v of [rgb.r, rgb.g, rgb.b]) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(255);
    }
    expect(rgbToOklab(rgb).L).toBeCloseTo(0.9, 2);
  });

  it("keeps in-gamut colours unchanged", () => {
    const lch = oklabToOklch(rgbToOklab({ r: 30, g: 120, b: 200 }));
    expect(oklchToRgb(lch)).toEqual({ r: 30, g: 120, b: 200 });
  });
});

describe("hex", () => {
  it("round-trips", () => {
    expect(rgbToHex({ r: 255, g: 8, b: 0 })).toBe("#ff0800");
    expect(hexToRgb("#FF0800")).toEqual({ r: 255, g: 8, b: 0 });
    expect(hexToRgb("1a2b3c")).toEqual({ r: 26, g: 43, b: 60 });
  });

  it("rejects invalid input", () => {
    expect(() => hexToRgb("#fff")).toThrow();
    expect(() => hexToRgb("nope")).toThrow();
  });

  it("produces grey for zero chroma", () => {
    const hex = oklchToHex({ L: 0.5, C: 0, h: 123 });
    const { r, g, b } = hexToRgb(hex);
    expect(r).toBe(g);
    expect(g).toBe(b);
  });
});

describe("relativeLuminance", () => {
  it("is 0 for black and 1 for white", () => {
    expect(relativeLuminance({ r: 0, g: 0, b: 0 })).toBe(0);
    expect(relativeLuminance({ r: 255, g: 255, b: 255 })).toBeCloseTo(1, 9);
  });
});
