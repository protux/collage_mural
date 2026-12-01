import { describe, expect, it } from "vitest";
import { choiceKey, PRESET_COLORS, resolveFrameColor } from "./frameColor";
import type { PaletteColor } from "./palette";

const suggestions = { light: "#eeeeee", dark: "#222222", accent: "#aa5500" };
const palette: PaletteColor[] = [{ hex: "#336699", weight: 1, lab: { L: 0.5, a: 0, b: 0 } }];

describe("resolveFrameColor", () => {
  it("resolves every kind", () => {
    expect(resolveFrameColor({ kind: "preset", id: "black" }, null, [])).toBe(PRESET_COLORS.black);
    expect(resolveFrameColor({ kind: "suggested", id: "dark" }, suggestions, [])).toBe("#222222");
    expect(resolveFrameColor({ kind: "palette", index: 0 }, null, palette)).toBe("#336699");
    expect(resolveFrameColor({ kind: "custom", hex: "#ABCDEF" }, null, [])).toBe("#ABCDEF");
  });

  it("falls back to white when the source is missing or invalid", () => {
    expect(resolveFrameColor({ kind: "suggested", id: "dark" }, null, [])).toBe("#ffffff");
    expect(resolveFrameColor({ kind: "palette", index: 3 }, null, palette)).toBe("#ffffff");
    expect(resolveFrameColor({ kind: "custom", hex: "red" }, null, [])).toBe("#ffffff");
  });
});

describe("choiceKey", () => {
  it("is unique per choice", () => {
    expect(choiceKey({ kind: "preset", id: "white" })).toBe("preset:white");
    expect(choiceKey({ kind: "suggested", id: "light" })).toBe("suggested:light");
    expect(choiceKey({ kind: "palette", index: 2 })).toBe("palette:2");
    expect(choiceKey({ kind: "custom", hex: "#000000" })).toBe("custom");
  });
});
