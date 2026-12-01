/**
 * Colour space conversions between sRGB (0..255), OKLab and OKLCH.
 * Reference: https://bottosson.github.io/posts/oklab/
 */

export interface Rgb {
  r: number;
  g: number;
  b: number;
}
export interface Oklab {
  L: number;
  a: number;
  b: number;
}
export interface Oklch {
  L: number;
  C: number;
  /** hue in degrees 0..360 */
  h: number;
}

const srgbToLinear = (c: number): number => {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};
const linearToSrgb = (v: number): number =>
  255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);

/** Lookup table for the 256 possible 8-bit channel values. */
const LINEAR_LUT = Float64Array.from({ length: 256 }, (_, i) => srgbToLinear(i));

export function rgbToOklab({ r, g, b }: Rgb): Oklab {
  const lr = LINEAR_LUT[Math.round(r)] ?? srgbToLinear(r);
  const lg = LINEAR_LUT[Math.round(g)] ?? srgbToLinear(g);
  const lb = LINEAR_LUT[Math.round(b)] ?? srgbToLinear(b);
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  return {
    L: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    a: 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    b: 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  };
}

/** OKLab to sRGB, not clamped (values outside 0..255 mean "out of gamut"). */
export function oklabToRgbUnclamped({ L, a, b }: Oklab): Rgb {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return {
    r: linearToSrgb(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    g: linearToSrgb(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    b: linearToSrgb(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  };
}

export function oklabToOklch({ L, a, b }: Oklab): Oklch {
  const C = Math.hypot(a, b);
  const h = ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;
  return { L, C, h };
}

export function oklchToOklab({ L, C, h }: Oklch): Oklab {
  const rad = (h * Math.PI) / 180;
  return { L, a: C * Math.cos(rad), b: C * Math.sin(rad) };
}

const EPS = 0.5; // tolerance in 0..255 units
const inGamut = ({ r, g, b }: Rgb): boolean =>
  [r, g, b].every((v) => v >= -EPS && v <= 255 + EPS && Number.isFinite(v));

/** Converts OKLCH to sRGB, reducing chroma until the colour fits into sRGB. */
export function oklchToRgb(color: Oklch): Rgb {
  const L = Math.min(Math.max(color.L, 0), 1);
  let rgb = oklabToRgbUnclamped(oklchToOklab({ ...color, L }));
  if (!inGamut(rgb)) {
    let lo = 0;
    let hi = color.C;
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      if (inGamut(oklabToRgbUnclamped(oklchToOklab({ L, C: mid, h: color.h })))) lo = mid;
      else hi = mid;
    }
    rgb = oklabToRgbUnclamped(oklchToOklab({ L, C: lo, h: color.h }));
  }
  const clamp = (v: number) => Math.min(255, Math.max(0, Math.round(v)));
  return { r: clamp(rgb.r), g: clamp(rgb.g), b: clamp(rgb.b) };
}

export function rgbToHex({ r, g, b }: Rgb): string {
  const hex = (v: number) =>
    Math.min(255, Math.max(0, Math.round(v)))
      .toString(16)
      .padStart(2, "0");
  return `#${hex(r)}${hex(g)}${hex(b)}`;
}

export function hexToRgb(hex: string): Rgb {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m?.[1]) throw new Error(`invalid hex colour: ${hex}`);
  const v = parseInt(m[1], 16);
  return { r: (v >> 16) & 255, g: (v >> 8) & 255, b: v & 255 };
}

export const oklchToHex = (c: Oklch): string => rgbToHex(oklchToRgb(c));

/** Euclidean distance in OKLab (roughly perceptual ΔE). */
export function deltaE(p: Oklab, q: Oklab): number {
  return Math.hypot(p.L - q.L, p.a - q.a, p.b - q.b);
}

/** WCAG relative luminance (0..1) of an sRGB colour. */
export function relativeLuminance({ r, g, b }: Rgb): number {
  return 0.2126 * srgbToLinear(r) + 0.7152 * srgbToLinear(g) + 0.0722 * srgbToLinear(b);
}
