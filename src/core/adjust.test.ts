import { describe, expect, it } from "vitest";
import {
  ASPECT_IDS,
  SIZE_IDS,
  sizeWeight,
  parseSizeId,
  withSize,
  clampZoom,
  DEFAULT_ADJUSTMENT,
  isDefault,
  layoutAspect,
  MAX_ZOOM,
  MIN_ZOOM,
  parseAspectId,
} from "./adjust";

describe("aspect presets", () => {
  it("offers exactly the agreed fixed aspect ratios", () => {
    expect(ASPECT_IDS).toEqual(["original", "1:1", "4:5", "2:3", "9:16", "5:4", "3:2", "16:9"]);
  });

  it("uses the photo's own aspect for 'original' and the preset otherwise", () => {
    expect(layoutAspect(4000, 3000, "original")).toBeCloseTo(4 / 3);
    expect(layoutAspect(4000, 3000, "2:3")).toBeCloseTo(2 / 3);
    expect(layoutAspect(4000, 3000, "9:16")).toBeCloseTo(9 / 16);
    expect(layoutAspect(1000, 3000, "16:9")).toBeCloseTo(16 / 9);
  });

  it("parses only known ids", () => {
    expect(parseAspectId("4:5")).toBe("4:5");
    expect(parseAspectId("original")).toBe("original");
    for (const bad of ["", "4:6", "toString", "1:1 "]) expect(parseAspectId(bad)).toBeNull();
  });
});

describe("zoom", () => {
  it("is clamped to 1..3 and survives invalid input", () => {
    expect([MIN_ZOOM, MAX_ZOOM]).toEqual([1, 3]);
    expect(clampZoom(0.5)).toBe(1);
    expect(clampZoom(2)).toBe(2);
    expect(clampZoom(10)).toBe(3);
    expect(clampZoom(Number.NaN)).toBe(1);
  });
});

describe("isDefault", () => {
  it("detects an untouched photo", () => {
    expect(isDefault(DEFAULT_ADJUSTMENT)).toBe(true);
    expect(isDefault({ ...DEFAULT_ADJUSTMENT, zoom: 1.5 })).toBe(false);
    expect(isDefault({ ...DEFAULT_ADJUSTMENT, aspect: "1:1" })).toBe(false);
    expect(isDefault({ ...DEFAULT_ADJUSTMENT, focus: { x: 0.2, y: 0.5 } })).toBe(false);
    expect(isDefault({ ...DEFAULT_ADJUSTMENT, rotation: 90 })).toBe(false);
    expect(isDefault({ ...DEFAULT_ADJUSTMENT, size: "large" })).toBe(false);
  });
});

describe("importance levels", () => {
  it("offers small, normal, large and main photo with growing target areas", () => {
    expect(SIZE_IDS).toEqual(["small", "normal", "large", "highlight"]);
    const weights = SIZE_IDS.map(sizeWeight);
    expect(sizeWeight("normal")).toBe(1);
    for (let i = 1; i < weights.length; i++) expect(weights[i]!).toBeGreaterThan(weights[i - 1]!);
  });

  it("parses only known levels", () => {
    expect(parseSizeId("large")).toBe("large");
    for (const bad of ["", "huge", "toString"]) expect(parseSizeId(bad)).toBeNull();
  });

  it("allows only one main photo: choosing a new one makes the old one normal", () => {
    const a = { ...DEFAULT_ADJUSTMENT };
    let map = withSize({}, "p1", "highlight");
    expect(map["p1"]?.size).toBe("highlight");
    map = withSize({ ...map, p2: { ...a, size: "large" } }, "p3", "highlight");
    expect(map["p1"]?.size).toBe("normal");
    expect(map["p2"]?.size).toBe("large"); // other levels stay
    expect(map["p3"]?.size).toBe("highlight");
  });

  it("keeps the other adjustments of a photo when changing its level", () => {
    const map = withSize({ p1: { ...DEFAULT_ADJUSTMENT, zoom: 2, aspect: "2:3" } }, "p1", "small");
    expect(map["p1"]).toMatchObject({ zoom: 2, aspect: "2:3", size: "small" });
  });
});
