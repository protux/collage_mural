import { describe, expect, it } from "vitest";
import {
  CENTER,
  coverSourceRect,
  effectiveFocus,
  keptFraction,
  panFocus,
  toPixelRect,
  zoomAt,
} from "./geometry";
import { createRng } from "./random";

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

describe("focus (choosing the visible part of a photo)", () => {
  it("centres the crop by default, exactly like before", () => {
    expect(coverSourceRect(400, 200, 1, CENTER)).toEqual(coverSourceRect(400, 200, 1));
  });

  it("moves the crop towards the focus point and clamps it to the image", () => {
    // 400x200 photo in a square cell: the visible window is 200x200
    expect(coverSourceRect(400, 200, 1, { x: 0.25, y: 0.5 })).toEqual({
      x: 0,
      y: 0,
      w: 200,
      h: 200,
    });
    expect(coverSourceRect(400, 200, 1, { x: 0, y: 0.5 })).toEqual({ x: 0, y: 0, w: 200, h: 200 });
    expect(coverSourceRect(400, 200, 1, { x: 1, y: 0.5 })).toEqual({
      x: 200,
      y: 0,
      w: 200,
      h: 200,
    });
    expect(coverSourceRect(400, 200, 1, { x: 0.6, y: 0.5 }).x).toBeCloseTo(140);
  });

  it("ignores the focus in a direction without spare image", () => {
    // full height is visible, so vertical focus cannot change anything
    expect(coverSourceRect(400, 200, 1, { x: 0.5, y: 0 })).toEqual(coverSourceRect(400, 200, 1));
  });

  it("effectiveFocus reports the reachable focus", () => {
    expect(effectiveFocus(400, 200, 1, { x: 0, y: 0 })).toEqual({ x: 0.25, y: 0.5 });
    expect(effectiveFocus(400, 200, 1, { x: 0.6, y: 0.9 })).toEqual({ x: 0.6, y: 0.5 });
  });

  it("panFocus makes the photo follow the drag", () => {
    // cell shown 100 px wide, visible window 200 px of the photo: 1 cell px = 2 photo px
    const moved = panFocus(CENTER, 10, 0, 400, 200, 100, 100);
    // dragging to the right moves the photo right, so we see more of its left part
    expect(moved.x).toBeCloseTo(0.5 - 20 / 400);
    expect(moved.y).toBe(0.5);
  });

  it("panFocus stops at the image border and keeps no hidden overshoot", () => {
    const far = panFocus(CENTER, 10_000, 10_000, 400, 200, 100, 100);
    expect(far).toEqual({ x: 0.25, y: 0.5 });
    // dragging back starts moving immediately (no dead zone)
    expect(panFocus(far, -10, 0, 400, 200, 100, 100).x).toBeGreaterThan(0.25);
  });

  it("panFocus is the identity for a zero drag and stays within [0, 1]", () => {
    const rng = createRng(4);
    for (let i = 0; i < 200; i++) {
      const w = 50 + rng() * 4000;
      const h = 50 + rng() * 4000;
      const cw = 20 + rng() * 800;
      const ch = 20 + rng() * 800;
      const f = effectiveFocus(w, h, cw / ch, { x: rng(), y: rng() });
      const same = panFocus(f, 0, 0, w, h, cw, ch);
      expect(same.x).toBeCloseTo(f.x, 9);
      expect(same.y).toBeCloseTo(f.y, 9);
      const p = panFocus(f, (rng() - 0.5) * 2000, (rng() - 0.5) * 2000, w, h, cw, ch);
      for (const v of [p.x, p.y]) {
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(1);
      }
      const r = coverSourceRect(w, h, cw / ch, p);
      expect(r.x).toBeGreaterThanOrEqual(-1e-9);
      expect(r.x + r.w).toBeLessThanOrEqual(w + 1e-9);
    }
  });
});

describe("zoom (tighter crop inside a cell)", () => {
  it("shrinks the visible window by the zoom factor around the focus", () => {
    // 400x200 photo, square cell: window 200x200 at zoom 1, 100x100 at zoom 2
    expect(coverSourceRect(400, 200, 1, CENTER, 2)).toEqual({ x: 150, y: 50, w: 100, h: 100 });
    // with zoom there is room to move vertically, too
    expect(coverSourceRect(400, 200, 1, { x: 0.5, y: 0 }, 2)).toEqual({
      x: 150,
      y: 0,
      w: 100,
      h: 100,
    });
  });

  it("panFocus moves less photo per pixel when zoomed in", () => {
    const at1 = panFocus(CENTER, 10, 0, 400, 200, 100, 100, 1);
    const at2 = panFocus(CENTER, 10, 0, 400, 200, 100, 100, 2);
    expect(0.5 - at2.x).toBeCloseTo((0.5 - at1.x) / 2);
  });

  it("zoomAt keeps the photo point under the anchor in place (property test)", () => {
    const rng = createRng(21);
    for (let i = 0; i < 300; i++) {
      const w = 200 + rng() * 4000;
      const h = 200 + rng() * 4000;
      const aspect = 0.4 + rng() * 2;
      const from = 1 + rng() * 2;
      const to = 1 + rng() * 2;
      const ax = rng();
      const ay = rng();
      const focus = effectiveFocus(w, h, aspect, { x: rng(), y: rng() }, from);
      const before = coverSourceRect(w, h, aspect, focus, from);
      const next = zoomAt(focus, from, to, ax, ay, w, h, aspect);
      const after = coverSourceRect(w, h, aspect, next, to);
      // the anchored photo point, unless clamping at the photo border had to move it
      const px = before.x + ax * before.w;
      const py = before.y + ay * before.h;
      // at a photo border (with floating point tolerance) the anchor may have to move
      const clampedX = after.x < 1e-6 || Math.abs(after.x + after.w - w) < 1e-6;
      const clampedY = after.y < 1e-6 || Math.abs(after.y + after.h - h) < 1e-6;
      if (!clampedX) expect(after.x + ax * after.w).toBeCloseTo(px, 6);
      if (!clampedY) expect(after.y + ay * after.h).toBeCloseTo(py, 6);
      expect(after.x).toBeGreaterThanOrEqual(-1e-9);
      expect(after.x + after.w).toBeLessThanOrEqual(w + 1e-6);
    }
  });

  it("zooming out to 1 returns to a reachable focus", () => {
    const zoomed = zoomAt(CENTER, 1, 3, 0, 0, 400, 200, 1);
    const back = zoomAt(zoomed, 3, 1, 0.5, 0.5, 400, 200, 1);
    expect(coverSourceRect(400, 200, 1, back, 1).h).toBe(200);
    expect(back.y).toBe(0.5);
  });
});
