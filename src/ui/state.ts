import type { FrameColorChoice } from "../core/frameColor";
import type { Adjustment } from "../core/adjust";
import { DEFAULT_FRAME_COLOR } from "../core/frameColor";
import type { ExportLongEdge, ExportType, FormatId } from "../core/formats";
import type { Locale, MessageKey } from "../i18n";

export interface ImageItem {
  id: string;
  name: string;
  /** original file; export decodes it again at the size it needs (ADR 0010) */
  file: File;
  /** oriented size of the original */
  width: number;
  height: number;
  /** downscaled bitmap for the preview */
  preview: ImageBitmap;
  thumbUrl: string;
  /** small RGBA sample for colour analysis */
  sample: Uint8ClampedArray;
}

/** A translatable message; translated when rendered, so it follows language changes. */
export interface StatusMessage {
  key: MessageKey;
  params?: Record<string, string | number>;
}

export interface Status {
  messages: StatusMessage[];
  error: boolean;
}

export const NO_STATUS: Status = { messages: [], error: false };

export interface AppState {
  images: ImageItem[];
  format: FormatId;
  rounded: boolean;
  /** gap in percent of the shorter collage edge, as chosen by the user */
  gapPercent: number;
  frame: FrameColorChoice;
  customHex: string;
  seed: number;
  /** format, zoom and visible part per photo id; missing = defaults (ADR 0017, 0018) */
  adjust: Readonly<Record<string, Adjustment>>;
  /** photo selected for adjusting (preview ring and photo panel) */
  selected: string | null;
  /** layout that "shuffle" moves away from; only applies to the same photos and format */
  avoid: { key: string; signature: string } | null;
  locale: Locale;
  exportEdge: ExportLongEdge;
  exportType: ExportType;
  importStatus: Status;
  exportStatus: Status;
  /** number of photos still being decoded */
  importing: number;
  exporting: boolean;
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
    adjust: {},
    selected: null,
    avoid: null,
    locale,
    exportEdge: 2048,
    exportType: "jpeg",
    importStatus: NO_STATUS,
    exportStatus: NO_STATUS,
    importing: 0,
    exporting: false,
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
