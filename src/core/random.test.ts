import { describe, expect, it } from "vitest";
import { createRng, pickWeighted, randInt } from "./random";

describe("createRng", () => {
  it("is deterministic per seed", () => {
    const a = createRng(42);
    const b = createRng(42);
    const c = createRng(43);
    const seqA = Array.from({ length: 5 }, a);
    expect(Array.from({ length: 5 }, b)).toEqual(seqA);
    expect(Array.from({ length: 5 }, c)).not.toEqual(seqA);
  });

  it("returns values in [0, 1)", () => {
    const rng = createRng(7);
    for (let i = 0; i < 10_000; i++) {
      const v = rng();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
});

describe("randInt", () => {
  it("covers the inclusive range", () => {
    const rng = createRng(1);
    const seen = new Set<number>();
    for (let i = 0; i < 1000; i++) seen.add(randInt(rng, 2, 5));
    expect([...seen].sort()).toEqual([2, 3, 4, 5]);
  });
});

describe("pickWeighted", () => {
  it("never picks zero-weight entries", () => {
    const rng = createRng(3);
    for (let i = 0; i < 1000; i++) expect(pickWeighted(rng, [0, 1, 0, 2])).not.toBe(0);
  });

  it("roughly follows the weights", () => {
    const rng = createRng(5);
    const counts = [0, 0];
    for (let i = 0; i < 10_000; i++) counts[pickWeighted(rng, [1, 3])]!++;
    expect(counts[1]! / 10_000).toBeCloseTo(0.75, 1);
  });

  it("falls back to uniform when all weights are zero", () => {
    const rng = createRng(5);
    const v = pickWeighted(rng, [0, 0, 0]);
    expect(v).toBeGreaterThanOrEqual(0);
    expect(v).toBeLessThan(3);
  });
});
