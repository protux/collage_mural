import { describe, expect, it } from "vitest";
import { createRng } from "./random";
import { rotateFocus, rotatedSize, rotateRectToSource, turn, type Rotation } from "./rotation";

const ROTATIONS: Rotation[] = [0, 90, 180, 270];

describe("turn", () => {
  it("steps clockwise and counter-clockwise in quarter turns", () => {
    expect(turn(0, 1)).toBe(90);
    expect(turn(270, 1)).toBe(0);
    expect(turn(0, -1)).toBe(270);
    expect(turn(90, -1)).toBe(0);
  });
});

describe("rotatedSize", () => {
  it("swaps width and height for quarter turns", () => {
    expect(rotatedSize(400, 200, 0)).toEqual({ width: 400, height: 200 });
    expect(rotatedSize(400, 200, 90)).toEqual({ width: 200, height: 400 });
    expect(rotatedSize(400, 200, 180)).toEqual({ width: 400, height: 200 });
    expect(rotatedSize(400, 200, 270)).toEqual({ width: 200, height: 400 });
  });
});

describe("rotateRectToSource", () => {
  // 400x200 photo, left half red; rotated clockwise it is 200x400 with red on top
  it("maps the top half of a clockwise rotated photo to the left half of the original", () => {
    expect(rotateRectToSource({ x: 0, y: 0, w: 200, h: 200 }, 90, 400, 200)).toEqual({
      x: 0,
      y: 0,
      w: 200,
      h: 200,
    });
    // bottom half of the rotated photo = right half of the original
    expect(rotateRectToSource({ x: 0, y: 200, w: 200, h: 200 }, 90, 400, 200)).toEqual({
      x: 200,
      y: 0,
      w: 200,
      h: 200,
    });
  });

  it("maps the left half of a clockwise rotated photo to the bottom half of the original", () => {
    expect(rotateRectToSource({ x: 0, y: 0, w: 100, h: 400 }, 90, 400, 200)).toEqual({
      x: 0,
      y: 100,
      w: 400,
      h: 100,
    });
  });

  it("handles 180 and 270 degrees", () => {
    // top-left quarter of a 180° rotated photo = bottom-right quarter of the original
    expect(rotateRectToSource({ x: 0, y: 0, w: 200, h: 100 }, 180, 400, 200)).toEqual({
      x: 200,
      y: 100,
      w: 200,
      h: 100,
    });
    // top half of a counter-clockwise (270°) rotated photo = right half of the original
    expect(rotateRectToSource({ x: 0, y: 0, w: 200, h: 200 }, 270, 400, 200)).toEqual({
      x: 200,
      y: 0,
      w: 200,
      h: 200,
    });
  });

  it("keeps every rect inside the original and preserves its area (property test)", () => {
    const rng = createRng(9);
    for (let i = 0; i < 400; i++) {
      const W = 50 + Math.floor(rng() * 4000);
      const H = 50 + Math.floor(rng() * 4000);
      const rot = ROTATIONS[i % 4]!;
      const { width, height } = rotatedSize(W, H, rot);
      const w = rng() * width;
      const h = rng() * height;
      const r = { x: rng() * (width - w), y: rng() * (height - h), w, h };
      const s = rotateRectToSource(r, rot, W, H);
      expect(s.x).toBeGreaterThanOrEqual(-1e-9);
      expect(s.y).toBeGreaterThanOrEqual(-1e-9);
      expect(s.x + s.w).toBeLessThanOrEqual(W + 1e-9);
      expect(s.y + s.h).toBeLessThanOrEqual(H + 1e-9);
      expect(s.w * s.h).toBeCloseTo(w * h, 6);
    }
  });
});

describe("rotateFocus", () => {
  it("keeps the same photo point in focus when the photo is turned", () => {
    // a point near the top-left of the photo is near the top-right after a clockwise turn
    const close = (f: { x: number; y: number }, x: number, y: number) => {
      expect(f.x).toBeCloseTo(x, 12);
      expect(f.y).toBeCloseTo(y, 12);
    };
    close(rotateFocus({ x: 0.1, y: 0.2 }, 1), 0.8, 0.1);
    close(rotateFocus({ x: 0.8, y: 0.1 }, -1), 0.1, 0.2);
    close(rotateFocus({ x: 0.5, y: 0.5 }, 1), 0.5, 0.5);
  });

  it("four quarter turns are the identity (property test)", () => {
    const rng = createRng(3);
    for (let i = 0; i < 100; i++) {
      const f = { x: rng(), y: rng() };
      let g = f;
      for (let k = 0; k < 4; k++) g = rotateFocus(g, 1);
      expect(g.x).toBeCloseTo(f.x, 12);
      expect(g.y).toBeCloseTo(f.y, 12);
    }
  });
});
