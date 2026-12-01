import type { FrameColorChoice } from "../core/frameColor";
import { DEFAULT_FRAME_COLOR } from "../core/frameColor";
import type { ExportLongEdge, ExportType, FormatId } from "../core/formats";
import type { Locale } from "../i18n";

export interface ImageItem {
  id: string;
  name: string;
  bitmap: ImageBitmap;
  width: number;
  height: number;
  thumbUrl: string;
  /** small RGBA sample for colour analysis */
  sample: Uint8ClampedArray;
}

export interface AppState {
  images: ImageItem[];
  format: FormatId;
  rounded: boolean;
  /** gap in percent of the shorter collage edge */
  gapPercent: number;
  frame: FrameColorChoice;
  customHex: string;
  seed: number;
  /** layout signature that "shuffle" should move away from */
  avoidLayout: string;
  locale: Locale;
  exportEdge: ExportLongEdge;
  exportType: ExportType;
}

export function initialState(locale: Locale): AppState {
  return {
    images: [],
    format: "square",
    rounded: true,
    gapPercent: 2,
    frame: DEFAULT_FRAME_COLOR,
    customHex: "#c2552d",
    seed: 1,
    avoidLayout: "",
    locale,
    exportEdge: 2048,
    exportType: "jpeg",
  };
}

export type Listener<S> = (state: S, previous: S) => void;

/** Minimal store: immutable updates, synchronous listeners. */
export function createStore<S>(initial: S) {
  let state = initial;
  const listeners = new Set<Listener<S>>();
  return {
    get: (): S => state,
    update(patch: Partial<S> | ((s: S) => Partial<S>)): void {
      const previous = state;
      const delta = typeof patch === "function" ? patch(state) : patch;
      state = { ...state, ...delta };
      for (const l of listeners) l(state, previous);
    },
    subscribe(listener: Listener<S>): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
export type Store<S> = ReturnType<typeof createStore<S>>;
