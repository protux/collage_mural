import { describe, expect, it } from "vitest";
import { coverSourceRect, keptFraction, toPixelRect } from "./geometry";

describe("coverSourceRect", () => {
  it("crops the sides of a wide image for a square target", () => {
    expect(coverSourceRect(400, 200, 1)).toEqual({ x: 100, y: 0, w: 200, h: 200 });
  });

  it("crops top and bottom of a tall image for a wide target", () => {
    expect(coverSourceRect(200, 400, 2)).toEqual({ x: 0, y: 150, w: 200, h: 100 });
  });

  it("keeps the full image when aspects match", () => {
    expect(coverSourceRect(300, 200, 1.5)).toEqual({ x: 0, y: 0, w: 300, h: 200 });
  });

  it("always stays within the image and matches the target aspect", () => {
    for (const [w, h, t] of [
      [123, 456, 0.3],
      [4000, 3000, 1.7],
      [10, 10, 5],
    ] as const) {
      const r = coverSourceRect(w, h, t);
      expect(r.x).toBeGreaterThanOrEqual(0);
      expect(r.y).toBeGreaterThanOrEqual(0);
      expect(r.x + r.w).toBeLessThanOrEqual(w + 1e-9);
      expect(r.y + r.h).toBeLessThanOrEqual(h + 1e-9);
      expect(r.w / r.h).toBeCloseTo(t, 9);
    }
  });
});

describe("keptFraction", () => {
  it("is 1 for equal aspects and symmetric", () => {
    expect(keptFraction(1.5, 1.5)).toBe(1);
    expect(keptFraction(2, 1)).toBe(0.5);
    expect(keptFraction(1, 2)).toBe(0.5);
  });

  it("is 0 for invalid input", () => {
    expect(keptFraction(0, 1)).toBe(0);
    expect(keptFraction(1, Number.NaN)).toBe(0);
  });
});

describe("toPixelRect", () => {
  it("makes adjacent cells share edges exactly", () => {
    const a = toPixelRect({ x: 0, y: 0, w: 1 / 3, h: 1 }, 1000, 500);
    const b = toPixelRect({ x: 1 / 3, y: 0, w: 2 / 3, h: 1 }, 1000, 500);
    expect(a.x + a.w).toBe(b.x);
    expect(b.x + b.w).toBe(1000);
  });
});
