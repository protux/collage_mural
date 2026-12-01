import type { FrameSuggestions, PaletteColor } from "./palette";

export const PRESET_COLORS = {
  white: "#ffffff",
  cream: "#f4efe6",
  grey: "#8a8a8a",
  black: "#111111",
} as const;
export type PresetId = keyof typeof PRESET_COLORS;
export type SuggestionId = keyof FrameSuggestions;

/** What the user picked. Suggestions are stored by id so they follow image changes. */
export type FrameColorChoice =
  | { kind: "preset"; id: PresetId }
  | { kind: "suggested"; id: SuggestionId }
  /** stores the colour itself, so the choice survives palette changes */
  | { kind: "palette"; hex: string }
  | { kind: "custom"; hex: string };

const HEX = /^#[0-9a-f]{6}$/i;

export const DEFAULT_FRAME_COLOR: FrameColorChoice = { kind: "preset", id: "white" };

/** Resolves a choice to a hex colour; falls back to white if the source is unavailable. */
export function resolveFrameColor(
  choice: FrameColorChoice,
  suggestions: FrameSuggestions | null,
): string {
  switch (choice.kind) {
    case "preset":
      return PRESET_COLORS[choice.id];
    case "suggested":
      return suggestions?.[choice.id] ?? PRESET_COLORS.white;
    case "palette":
    case "custom":
      return HEX.test(choice.hex) ? choice.hex : PRESET_COLORS.white;
  }
}

/**
 * After the photos changed: a palette colour that is no longer in the palette becomes a
 * custom colour, so the frame keeps its colour and the UI still shows a selection.
 */
export function reconcileFrameChoice(
  choice: FrameColorChoice,
  palette: readonly PaletteColor[],
): FrameColorChoice {
  if (choice.kind !== "palette") return choice;
  const hex = choice.hex.toLowerCase();
  return palette.some((p) => p.hex.toLowerCase() === hex)
    ? choice
    : { kind: "custom", hex: choice.hex };
}

/** Inverse of choiceKey; returns null for anything unexpected. */
export function parseChoice(value: string, customHex: string): FrameColorChoice | null {
  const sep = value.indexOf(":");
  const kind = sep < 0 ? value : value.slice(0, sep);
  const id = sep < 0 ? "" : value.slice(sep + 1);
  if (kind === "preset" && Object.hasOwn(PRESET_COLORS, id)) return { kind, id: id as PresetId };
  if (kind === "suggested" && (id === "light" || id === "dark" || id === "accent"))
    return { kind, id };
  if (kind === "palette" && HEX.test(id)) return { kind, hex: id };
  if (kind === "custom" && id === "") return { kind, hex: customHex };
  return null;
}

/** Stable string key for a choice, e.g. for radio button values. */
export function choiceKey(choice: FrameColorChoice): string {
  switch (choice.kind) {
    case "preset":
    case "suggested":
      return `${choice.kind}:${choice.id}`;
    case "palette":
      return `palette:${choice.hex}`;
    case "custom":
      return "custom";
  }
}
