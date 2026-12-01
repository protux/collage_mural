import { describe, expect, it } from "vitest";
import {
  choiceKey,
  parseChoice,
  PRESET_COLORS,
  reconcileFrameChoice,
  resolveFrameColor,
} from "./frameColor";
import type { PaletteColor } from "./palette";

const suggestions = { light: "#eeeeee", dark: "#222222", accent: "#aa5500" };
const palette: PaletteColor[] = [{ hex: "#336699", weight: 1, lab: { L: 0.5, a: 0, b: 0 } }];

describe("resolveFrameColor", () => {
  it("resolves every kind", () => {
    expect(resolveFrameColor({ kind: "preset", id: "black" }, null)).toBe(PRESET_COLORS.black);
    expect(resolveFrameColor({ kind: "suggested", id: "dark" }, suggestions)).toBe("#222222");
    expect(resolveFrameColor({ kind: "palette", hex: "#336699" }, null)).toBe("#336699");
    expect(resolveFrameColor({ kind: "custom", hex: "#ABCDEF" }, null)).toBe("#ABCDEF");
  });

  it("falls back to white when the source is missing or invalid", () => {
    expect(resolveFrameColor({ kind: "suggested", id: "dark" }, null)).toBe("#ffffff");
    expect(resolveFrameColor({ kind: "custom", hex: "red" }, null)).toBe("#ffffff");
  });
});

describe("choiceKey", () => {
  it("is unique per choice", () => {
    expect(choiceKey({ kind: "preset", id: "white" })).toBe("preset:white");
    expect(choiceKey({ kind: "suggested", id: "light" })).toBe("suggested:light");
    expect(choiceKey({ kind: "palette", hex: "#336699" })).toBe("palette:#336699");
    expect(choiceKey({ kind: "custom", hex: "#000000" })).toBe("custom");
  });
});

describe("palette choices keep their colour when the photos change", () => {
  it("resolves to the stored colour even if the palette no longer contains it", () => {
    expect(resolveFrameColor({ kind: "palette", hex: "#aa0000" }, null)).toBe("#aa0000");
  });

  it("turns a vanished palette colour into a custom colour, so the UI still shows a selection", () => {
    expect(reconcileFrameChoice({ kind: "palette", hex: "#aa0000" }, palette)).toEqual({
      kind: "custom",
      hex: "#aa0000",
    });
    expect(reconcileFrameChoice({ kind: "palette", hex: "#336699" }, palette)).toEqual({
      kind: "palette",
      hex: "#336699",
    });
    expect(reconcileFrameChoice({ kind: "preset", id: "white" }, [])).toEqual({
      kind: "preset",
      id: "white",
    });
  });
});

describe("parseChoice", () => {
  it("round-trips every kind through choiceKey", () => {
    const choices = [
      { kind: "preset", id: "black" },
      { kind: "suggested", id: "accent" },
      { kind: "palette", hex: "#336699" },
    ] as const;
    for (const c of choices) expect(parseChoice(choiceKey(c), "#000000")).toEqual(c);
    expect(parseChoice("custom", "#123456")).toEqual({ kind: "custom", hex: "#123456" });
  });

  it("rejects unknown or malformed values", () => {
    for (const v of [
      "",
      "preset:pink",
      "suggested:x",
      "palette:red",
      "palette:",
      "nope:1",
      "preset:toString",
    ])
      expect(parseChoice(v, "#000000"), v).toBeNull();
  });
});
