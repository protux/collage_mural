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
  | { kind: "palette"; index: number }
  | { kind: "custom"; hex: string };

export const DEFAULT_FRAME_COLOR: FrameColorChoice = { kind: "preset", id: "white" };

/** Resolves a choice to a hex colour; falls back to white if the source is unavailable. */
export function resolveFrameColor(
  choice: FrameColorChoice,
  suggestions: FrameSuggestions | null,
  palette: readonly PaletteColor[],
): string {
  switch (choice.kind) {
    case "preset":
      return PRESET_COLORS[choice.id];
    case "suggested":
      return suggestions?.[choice.id] ?? PRESET_COLORS.white;
    case "palette":
      return palette[choice.index]?.hex ?? PRESET_COLORS.white;
    case "custom":
      return /^#[0-9a-f]{6}$/i.test(choice.hex) ? choice.hex : PRESET_COLORS.white;
  }
}

/** Stable string key for a choice, e.g. for radio button values. */
export function choiceKey(choice: FrameColorChoice): string {
  switch (choice.kind) {
    case "preset":
    case "suggested":
      return `${choice.kind}:${choice.id}`;
    case "palette":
      return `palette:${choice.index}`;
    case "custom":
      return "custom";
  }
}
