import {
  deltaE,
  oklabToOklch,
  oklchToHex,
  rgbToHex,
  oklabToRgbUnclamped,
  rgbToOklab,
  type Oklab,
} from "./color";
import { createRng, pickWeighted } from "./random";

/**
 * Palette extraction and frame colour suggestions, see ADR 0006.
 */

export interface PixelSample {
  /** RGBA bytes, e.g. from ImageData.data */
  data: Uint8ClampedArray | Uint8Array;
}

export interface PaletteColor {
  lab: Oklab;
  hex: string;
  /** share of all images (0..1) */
  weight: number;
}

export interface FrameSuggestions {
  light: string;
  dark: string;
  accent: string;
}

export const PALETTE_SIZE = 6;
const MERGE_DISTANCE = 0.04;
const KMEANS_ITERATIONS = 20;
/** below this chroma a colour counts as neutral (grey) */
const NEUTRAL_CHROMA = 0.02;
/** a hue family must cover at least this share of the photos to tint light/dark */
const MIN_FAMILY_WEIGHT = 0.08;
/** clusters whose hues differ by less than this (degrees) form one hue family */
const HUE_FAMILY_RANGE = 35;

const hueDistance = (a: number, b: number): number => {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
};

interface LchWeighted {
  L: number;
  C: number;
  h: number;
  weight: number;
}

/**
 * Hue of the most characteristic hue family: shades of one hue (e.g. several blues of
 * the sea) often end up in separate clusters and must count together. Returns the
 * weight·chroma weighted circular mean hue and the family's representative chroma.
 */
export function dominantHue(
  colors: readonly LchWeighted[],
): { h: number; C: number; weight: number } | null {
  let best: { score: number; members: LchWeighted[] } | null = null;
  for (const c of colors) {
    const members = colors.filter((o) => hueDistance(o.h, c.h) < HUE_FAMILY_RANGE);
    const score = members.reduce((s, m) => s + m.weight * m.C, 0);
    if (!best || score > best.score) best = { score, members };
  }
  if (!best) return null;
  let x = 0;
  let y = 0;
  let w = 0;
  for (const m of best.members) {
    const k = m.weight * m.C;
    x += k * Math.cos((m.h * Math.PI) / 180);
    y += k * Math.sin((m.h * Math.PI) / 180);
    w += m.weight;
  }
  const h = ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
  const C = best.members.reduce((s, m) => s + m.weight * m.C, 0) / w;
  return { h, C, weight: w };
}

interface WeightedPoints {
  L: Float64Array;
  a: Float64Array;
  b: Float64Array;
  w: Float64Array;
  length: number;
}

/** Converts RGBA samples into weighted OKLab points; each image gets the same total weight. */
export function samplesToPoints(samples: readonly PixelSample[]): WeightedPoints {
  let total = 0;
  for (const s of samples) total += Math.floor(s.data.length / 4);
  const pts: WeightedPoints = {
    L: new Float64Array(total),
    a: new Float64Array(total),
    b: new Float64Array(total),
    w: new Float64Array(total),
    length: 0,
  };
  // Cache conversions; photos repeat colours a lot.
  const cache = new Map<number, Oklab>();
  for (const s of samples) {
    const d = s.data;
    const start = pts.length;
    for (let i = 0; i + 3 < d.length; i += 4) {
      if ((d[i + 3] ?? 255) < 128) continue;
      const r = d[i] ?? 0;
      const g = d[i + 1] ?? 0;
      const b = d[i + 2] ?? 0;
      const key = (r << 16) | (g << 8) | b;
      let lab = cache.get(key);
      if (!lab) {
        lab = rgbToOklab({ r, g, b });
        cache.set(key, lab);
      }
      const j = pts.length++;
      pts.L[j] = lab.L;
      pts.a[j] = lab.a;
      pts.b[j] = lab.b;
    }
    const count = pts.length - start;
    for (let j = start; j < pts.length; j++) pts.w[j] = 1 / count;
  }
  return pts;
}

/** Weighted k-means with k-means++ initialisation. Deterministic for a given seed. */
export function kmeans(
  pts: WeightedPoints,
  k: number,
  seed = 1,
): { centers: Oklab[]; weights: number[] } {
  const n = pts.length;
  if (n === 0) return { centers: [], weights: [] };
  const rng = createRng(seed);
  const centers: Oklab[] = [];
  const dist = new Float64Array(n).fill(Infinity);
  const sqDist = (j: number, c: Oklab) =>
    ((pts.L[j] ?? 0) - c.L) ** 2 + ((pts.a[j] ?? 0) - c.a) ** 2 + ((pts.b[j] ?? 0) - c.b) ** 2;

  // k-means++ seeding
  let idx = pickWeighted(rng, Array.from(pts.w.subarray(0, n)));
  for (let c = 0; c < k; c++) {
    const center = { L: pts.L[idx] ?? 0, a: pts.a[idx] ?? 0, b: pts.b[idx] ?? 0 };
    centers.push(center);
    const weights: number[] = new Array<number>(n);
    for (let j = 0; j < n; j++) {
      dist[j] = Math.min(dist[j] ?? Infinity, sqDist(j, center));
      weights[j] = (dist[j] ?? 0) * (pts.w[j] ?? 0);
    }
    if (weights.every((w) => w === 0)) break; // fewer distinct colours than k
    idx = pickWeighted(rng, weights);
  }

  const assign = new Int32Array(n);
  let clusterWeights: number[] = [];
  for (let iter = 0; iter < KMEANS_ITERATIONS; iter++) {
    let changed = false;
    for (let j = 0; j < n; j++) {
      let best = 0;
      let bestD = Infinity;
      for (let c = 0; c < centers.length; c++) {
        const d = sqDist(j, centers[c] as Oklab);
        if (d < bestD) {
          bestD = d;
          best = c;
        }
      }
      if (assign[j] !== best || iter === 0) changed = true;
      assign[j] = best;
    }
    const sum = centers.map(() => ({ L: 0, a: 0, b: 0, w: 0 }));
    for (let j = 0; j < n; j++) {
      const s = sum[assign[j] ?? 0];
      if (!s) continue;
      const w = pts.w[j] ?? 0;
      s.L += (pts.L[j] ?? 0) * w;
      s.a += (pts.a[j] ?? 0) * w;
      s.b += (pts.b[j] ?? 0) * w;
      s.w += w;
    }
    sum.forEach((s, c) => {
      if (s.w > 0) centers[c] = { L: s.L / s.w, a: s.a / s.w, b: s.b / s.w };
    });
    clusterWeights = sum.map((s) => s.w);
    if (!changed) break;
  }
  const total = clusterWeights.reduce((s, w) => s + w, 0) || 1;
  return { centers, weights: clusterWeights.map((w) => w / total) };
}

/** Extracts up to PALETTE_SIZE dominant colours, sorted by weight (descending). */
export function extractPalette(samples: readonly PixelSample[], k = PALETTE_SIZE): PaletteColor[] {
  const pts = samplesToPoints(samples);
  const { centers, weights } = kmeans(pts, k);
  let colors = centers
    .map((lab, i) => ({ lab, weight: weights[i] ?? 0 }))
    .filter((c) => c.weight > 0)
    .sort((p, q) => q.weight - p.weight);

  // merge near duplicates into the heavier colour
  const merged: { lab: Oklab; weight: number }[] = [];
  for (const c of colors) {
    const twin = merged.find((m) => deltaE(m.lab, c.lab) < MERGE_DISTANCE);
    if (twin) {
      const w = twin.weight + c.weight;
      twin.lab = {
        L: (twin.lab.L * twin.weight + c.lab.L * c.weight) / w,
        a: (twin.lab.a * twin.weight + c.lab.a * c.weight) / w,
        b: (twin.lab.b * twin.weight + c.lab.b * c.weight) / w,
      };
      twin.weight = w;
    } else merged.push({ ...c });
  }
  colors = merged.sort((p, q) => q.weight - p.weight);
  return colors.map((c) => ({ ...c, hex: rgbToHex(oklabToRgbUnclamped(c.lab)) }));
}

/** Derives light, dark and accent frame colours from a palette. */
export function suggestFrameColors(palette: readonly PaletteColor[]): FrameSuggestions {
  const lch = palette.map((p) => ({ ...oklabToOklch(p.lab), weight: p.weight }));
  const colorful = lch.filter((c) => c.C >= NEUTRAL_CHROMA);
  if (colorful.length === 0) {
    return { light: "#f2f2f2", dark: "#262626", accent: "#7a7a7a" };
  }
  const maxBy = <T>(xs: readonly T[], f: (x: T) => number): T =>
    xs.reduce((best, x) => (f(x) > f(best) ? x : best));

  const family = dominantHue(colorful);
  // Mostly colourless photos (e.g. black and white with a small red detail) get neutral
  // light/dark tones; the detail may still serve as accent.
  const tint = family && family.weight >= MIN_FAMILY_WEIGHT ? family : { h: 0, C: 0 };
  const accent = maxBy(colorful, (c) => Math.sqrt(c.weight) * c.C);
  return {
    light: oklchToHex({ L: 0.94, C: Math.min(tint.C, 0.03), h: tint.h }),
    dark: oklchToHex({ L: 0.24, C: Math.min(tint.C, 0.04), h: tint.h }),
    accent: oklchToHex({
      L: Math.min(Math.max(accent.L, 0.45), 0.75),
      C: Math.min(accent.C, 0.15),
      h: accent.h,
    }),
  };
}
