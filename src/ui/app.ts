import {
  choiceKey,
  parseChoice,
  PRESET_COLORS,
  reconcileFrameChoice,
  resolveFrameColor,
  type FrameColorChoice,
  type PresetId,
  type SuggestionId,
} from "../core/frameColor";
import { EXPORT_LONG_EDGES, exportFilename, formatAspect, type FormatId } from "../core/formats";
import {
  ASPECT_IDS,
  ASPECT_PRESETS,
  clampZoom,
  DEFAULT_ADJUSTMENT,
  layoutAspect,
  parseAspectId,
  parseSizeId,
  sizeWeight,
  withSize,
  type Adjustment,
  type SizeId,
} from "../core/adjust";
import { CENTER, panFocus, zoomAt, type Focus } from "../core/geometry";
import { rotatedSize, rotateFocus, turn } from "../core/rotation";
import { MAX_IMAGES, filterImageFiles, planImport, previewEdge } from "../core/imports";
import {
  computeLayout,
  effectiveGap,
  placeTree,
  treeSignature,
  type Cell,
  type LayoutTree,
} from "../core/layout";
import { moveItem } from "../core/list";
import {
  extractPalette,
  suggestFrameColors,
  type FrameSuggestions,
  type PaletteColor,
} from "../core/palette";
import { DICTIONARIES, STORAGE_KEY, translate, type Locale, type MessageKey } from "../i18n";
import { drawSelection, renderCollage, ROUNDED_RADIUS } from "../render/renderCollage";
import {
  canCopyImage,
  canShareFiles,
  copyImage,
  downloadBlob,
  renderToBlob,
  shareBlob,
  type ExportJob,
} from "./exporter";
import { loadImages, releaseImage } from "./imageImport";
import {
  createStore,
  initialState,
  NO_STATUS,
  type AppState,
  type ImageItem,
  type Status,
  type StatusMessage,
  type Store,
} from "./state";

/* ---------- DOM helpers ---------- */

function $<T extends HTMLElement>(selector: string, type: new () => T): T {
  const el = document.querySelector(selector);
  if (!(el instanceof type)) throw new Error(`missing element ${selector}`);
  return el;
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<Record<string, string>> = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) if (v !== undefined) node.setAttribute(k, v);
  node.append(...children);
  return node;
}

const isKey = (k: string | undefined): k is MessageKey => !!k && k in DICTIONARIES.de;

function queryDom() {
  return {
    langToggle: $("#lang-toggle", HTMLButtonElement),
    fileInput: $("#file-input", HTMLInputElement),
    dropzone: $("#dropzone", HTMLLabelElement),
    dropTitle: $("#drop-title", HTMLSpanElement),
    overlay: $("#drop-overlay", HTMLDivElement),
    importStatus: $("#import-status", HTMLParagraphElement),
    imageCount: $("#image-count", HTMLSpanElement),
    thumbs: $("#thumbs", HTMLOListElement),
    thumbsFooter: $("#thumbs-footer", HTMLDivElement),
    clear: $("#clear-images", HTMLButtonElement),
    gap: $("#gap", HTMLInputElement),
    gapOutput: $("#gap-output", HTMLOutputElement),
    presetSwatches: $("#preset-swatches", HTMLDivElement),
    suggestedSwatches: $("#suggested-swatches", HTMLDivElement),
    suggestedHint: $("#suggested-hint", HTMLParagraphElement),
    paletteGroup: $("#palette-group", HTMLDivElement),
    paletteSwatches: $("#palette-swatches", HTMLDivElement),
    customRadio: $("#custom-radio", HTMLInputElement),
    customColor: $("#custom-color", HTMLInputElement),
    customHex: $("#custom-hex", HTMLInputElement),
    stage: $("#stage-canvas", HTMLDivElement),
    preview: $("#preview", HTMLCanvasElement),
    empty: $("#stage-empty", HTMLParagraphElement),
    previewHint: $("#preview-hint", HTMLParagraphElement),
    photoPanel: $("#photo-panel", HTMLElement),
    sidebar: $("aside.panel", HTMLElement),
    photoTitle: $("#photo-title", HTMLHeadingElement),
    photoClose: $("#photo-close", HTMLButtonElement),
    photoAspects: $("#photo-aspects", HTMLDivElement),
    photoSizes: $("#photo-sizes", HTMLDivElement),
    photoZoom: $("#photo-zoom", HTMLInputElement),
    photoZoomOutput: $("#photo-zoom-output", HTMLOutputElement),
    photoReset: $("#photo-reset", HTMLButtonElement),
    photoRotateLeft: $("#photo-rotate-left", HTMLButtonElement),
    photoRotateRight: $("#photo-rotate-right", HTMLButtonElement),
    shuffle: $("#shuffle", HTMLButtonElement),
    exportSize: $("#export-size", HTMLSelectElement),
    exportType: $("#export-type", HTMLSelectElement),
    download: $("#download", HTMLButtonElement),
    share: $("#share", HTMLButtonElement),
    shareLabel: $("#share-label", HTMLSpanElement),
    exportStatus: $("#export-status", HTMLParagraphElement),
  };
}
type Dom = ReturnType<typeof queryDom>;
type T = (key: MessageKey, params?: Record<string, string | number>) => string;

/* ---------- derived data (memoised) ---------- */

function memo<A, R>(keyOf: (a: A) => string, compute: (a: A) => R): (a: A) => R {
  let lastKey: string | null = null;
  let last: R;
  return (a) => {
    const key = keyOf(a);
    if (key !== lastKey) {
      last = compute(a);
      lastKey = key;
    }
    return last;
  };
}

interface ColorInfo {
  palette: PaletteColor[];
  suggestions: FrameSuggestions | null;
}

const idsKey = (images: readonly ImageItem[]) => images.map((i) => i.id).join(",");

const colorInfo = memo(
  // The palette does not depend on order: key and input are sorted by id.
  (images: readonly ImageItem[]) =>
    images
      .map((i) => i.id)
      .sort()
      .join(","),
  (images: readonly ImageItem[]): ColorInfo => {
    if (images.length === 0) return { palette: [], suggestions: null };
    const sorted = [...images].sort((a, b) => (a.id < b.id ? -1 : 1));
    const palette = extractPalette(sorted.map((i) => ({ data: i.sample })));
    return { palette, suggestions: suggestFrameColors(palette) };
  },
);

const adjOf = (s: AppState, id: string): Adjustment => s.adjust[id] ?? DEFAULT_ADJUSTMENT;
/** Size of a photo as shown, i.e. after its rotation (ADR 0019). */
const photoSize = (s: AppState, i: ImageItem) =>
  rotatedSize(i.width, i.height, adjOf(s, i.id).rotation);
/** Aspect ratios the layout works with: the photo's own or the chosen preset (ADR 0018). */
const aspectsOf = (s: AppState) =>
  s.images.map((i) => {
    const { width, height } = photoSize(s, i);
    return layoutAspect(width, height, adjOf(s, i.id).aspect);
  });
const gapOf = (s: AppState) => effectiveGap(s.gapPercent / 100, s.images.length);
/** Inputs that require a new layout search. The frame width is not one of them. */
const searchKey = (s: AppState) =>
  `${idsKey(s.images)}|${s.images
    .map((i) => {
      const a = adjOf(s, i.id);
      return `${a.aspect}@${a.rotation}@${a.size}`;
    })
    .join(",")}|${s.format}`;
/** Target area per photo from its importance level (ADR 0020). */
const weightsOf = (s: AppState) => s.images.map((i) => sizeWeight(adjOf(s, i.id).size));
const avoidFor = (s: AppState) => (s.avoid?.key === searchKey(s) ? s.avoid.signature : "");

const treeFor = memo(
  (s: AppState) => `${searchKey(s)}|${s.seed}|${avoidFor(s)}`,
  (s: AppState): LayoutTree | null =>
    computeLayout(aspectsOf(s), {
      aspect: formatAspect(s.format),
      gap: gapOf(s),
      seed: s.seed,
      avoid: avoidFor(s),
      weights: weightsOf(s),
    }).tree,
);

/** Changing the frame width only re-places the existing tree (ADR 0011). */
const cellsFor = memo(
  (s: AppState) => `${searchKey(s)}|${s.seed}|${avoidFor(s)}|${gapOf(s)}`,
  (s: AppState): Cell[] => {
    const tree = treeFor(s);
    return tree ? placeTree(tree, aspectsOf(s), formatAspect(s.format), gapOf(s)) : [];
  },
);

const frameColorOf = (s: AppState) => resolveFrameColor(s.frame, colorInfo(s.images).suggestions);
const focusList = (s: AppState) => s.images.map((i) => adjOf(s, i.id).focus);
const zoomList = (s: AppState) => s.images.map((i) => adjOf(s, i.id).zoom);
const rotationList = (s: AppState) => s.images.map((i) => adjOf(s, i.id).rotation);

function exportJob(s: AppState, type = s.exportType): ExportJob {
  return {
    cells: cellsFor(s),
    images: s.images,
    frameColor: frameColorOf(s),
    cornerRadius: s.rounded ? ROUNDED_RADIUS : 0,
    focus: focusList(s),
    zoom: zoomList(s),
    rotation: rotationList(s),
    format: s.format,
    longEdge: s.exportEdge,
    type,
  };
}

/** Identifies the exported image, to reuse an already rendered blob. */
const exportKey = (s: AppState, type = s.exportType) =>
  `${cellsFor(s)
    .map((c) => `${c.x},${c.y},${c.w},${c.h}`)
    .join(
      ";",
    )}|${idsKey(s.images)}|${JSON.stringify(s.images.map((i) => adjOf(s, i.id)))}|${frameColorOf(s)}|${s.rounded}|${s.format}|${s.exportEdge}|${type}`;

const status = (error: boolean, ...messages: StatusMessage[]): Status => ({ messages, error });

/* ---------- app ---------- */

export function startApp(locale: Locale): void {
  const store = createStore(initialState(locale));
  const dom = queryDom();
  const t: T = (key, params) => translate(store.get().locale, key, params);

  wireLanguage(store, dom);
  wireImport(store, dom);
  wireThumbs(store, dom);
  wireOptions(store, dom);
  wireExport(store, dom, t);
  wirePhotoAdjusting(store, dom);
  wireUnloadGuard(store);

  let frame = 0;
  const schedulePreview = () => {
    if (frame) return;
    dom.preview.dataset.pending = "true"; // test hook: a redraw is due
    frame = requestAnimationFrame(() => {
      frame = 0;
      drawPreview(store.get(), dom);
      delete dom.preview.dataset.pending;
    });
  };
  new ResizeObserver(schedulePreview).observe(dom.stage);

  const render = (s: AppState, prev: AppState | null) => {
    const localeChanged = !prev || prev.locale !== s.locale;
    const imagesChanged = !prev || prev.images !== s.images;
    const aspectsChanged =
      !prev ||
      s.images.some(
        (i) =>
          adjOf(s, i.id).aspect !== adjOf(prev, i.id).aspect ||
          adjOf(s, i.id).rotation !== adjOf(prev, i.id).rotation ||
          adjOf(s, i.id).size !== adjOf(prev, i.id).size,
      );
    if (localeChanged) applyTexts(s.locale);
    if (localeChanged || imagesChanged) renderSwatches(s, dom, t);
    if (localeChanged || imagesChanged || aspectsChanged) renderThumbs(s, dom, t);
    syncControls(s, dom, t);
    schedulePreview();
  };
  store.subscribe((s, prev) => render(s, prev));
  render(store.get(), null);
}

/** Replaces the photo list; keeps the frame colour consistent with the new palette. */
function setImages(store: Store<AppState>, images: ImageItem[]): void {
  store.update((s) => {
    const frame = reconcileFrameChoice(s.frame, colorInfo(images).palette);
    const ids = new Set(images.map((i) => i.id));
    return {
      images,
      frame,
      // forget adjustments and selection of removed photos
      adjust: Object.fromEntries(Object.entries(s.adjust).filter(([id]) => ids.has(id))),
      selected: s.selected && ids.has(s.selected) ? s.selected : null,
      ...(frame.kind === "custom" && frame !== s.frame ? { customHex: frame.hex } : {}),
    };
  });
}

/* ---------- texts ---------- */

function applyTexts(locale: Locale): void {
  const dict = DICTIONARIES[locale];
  document.documentElement.lang = locale;
  document.title = dict["app.title"];
  document.querySelectorAll<HTMLElement>("[data-i18n]").forEach((node) => {
    const key = node.dataset.i18n;
    if (isKey(key)) node.textContent = dict[key];
  });
  document.querySelectorAll<HTMLElement>("[data-i18n-aria]").forEach((node) => {
    const key = node.dataset.i18nAria;
    if (isKey(key)) node.setAttribute("aria-label", dict[key]);
  });
  // The privacy policy exists as a German original and an English translation.
  const privacy = document.querySelector<HTMLAnchorElement>("#privacy-link");
  if (privacy) privacy.href = locale === "de" ? "./datenschutz.html" : "./privacy.html";
  document.querySelectorAll<HTMLElement>("[data-i18n-title]").forEach((node) => {
    const key = node.dataset.i18nTitle;
    if (isKey(key)) node.title = dict[key];
  });
}

function wireLanguage(store: Store<AppState>, dom: Dom): void {
  dom.langToggle.addEventListener("click", () => {
    const locale: Locale = store.get().locale === "de" ? "en" : "de";
    try {
      localStorage.setItem(STORAGE_KEY, locale);
    } catch {
      // storage may be unavailable (private mode); the choice then lasts only this visit
    }
    store.update({ locale });
  });
}

function renderStatus(node: HTMLElement, st: Status, t: T): void {
  node.textContent = st.messages.map((m) => t(m.key, m.params)).join(" ");
  node.classList.toggle("error", st.error);
}

/* ---------- import ---------- */

function wireImport(store: Store<AppState>, dom: Dom): void {
  // Messages of overlapping imports are collected and shown together, so an import that
  // finishes later cannot hide the hints of another one (e.g. the photo limit).
  let batch: StatusMessage[] = [];
  const note = (m: StatusMessage) => {
    const key = JSON.stringify(m);
    if (!batch.some((b) => JSON.stringify(b) === key)) batch.push(m);
  };
  const statusFor = (importing: number): Status =>
    importing > 0
      ? status(batch.length > 0, { key: "drop.loading" }, ...batch)
      : batch.length > 0
        ? status(true, ...batch)
        : NO_STATUS;

  const addFiles = async (files: Iterable<File>) => {
    const candidates = filterImageFiles(files);
    if (candidates.length === 0) return;
    const s = store.get();
    if (s.importing === 0) batch = []; // a new batch of imports starts
    const plan = planImport({
      existing: s.images.length,
      pending: s.importing,
      offered: candidates.length,
      max: MAX_IMAGES,
    });
    if (plan.rejected) note({ key: "drop.limit", params: { max: MAX_IMAGES } });
    const accepted = candidates.slice(0, plan.accept);
    if (accepted.length === 0) {
      store.update({ importStatus: statusFor(s.importing) });
      return;
    }
    const importing = s.importing + accepted.length;
    store.update({ importing, importStatus: statusFor(importing) });
    const results = await loadImages(accepted, previewEdge(s.images.length + importing));
    const loaded: ImageItem[] = [];
    const failed: string[] = [];
    results.forEach((r, i) =>
      r.status === "fulfilled" ? loaded.push(r.value) : failed.push(accepted[i]?.name ?? "?"),
    );
    if (failed.length) note({ key: "drop.errors", params: { files: failed.join(", ") } });
    const still = store.get().importing - accepted.length;
    store.update({ importing: still, importStatus: statusFor(still) });
    if (loaded.length) setImages(store, [...store.get().images, ...loaded]);
  };

  dom.fileInput.addEventListener("change", () => {
    if (dom.fileInput.files) void addFiles([...dom.fileInput.files]);
    dom.fileInput.value = "";
  });

  // Whole-window drop. Every drag is handled here, so that e.g. a dropped link can
  // never navigate away and lose the photos (only file drops do something).
  const hasFiles = (e: DragEvent) =>
    !!e.dataTransfer && [...e.dataTransfer.types].includes("Files");
  let depth = 0;
  const hideOverlay = () => {
    depth = 0;
    dom.overlay.classList.remove("is-visible");
  };
  window.addEventListener("dragenter", (e) => {
    if (!hasFiles(e)) return;
    depth++;
    dom.overlay.classList.add("is-visible");
  });
  window.addEventListener("dragleave", (e) => {
    if (!hasFiles(e)) return;
    depth = Math.max(0, depth - 1);
    if (depth === 0) dom.overlay.classList.remove("is-visible");
  });
  window.addEventListener("dragover", (e) => {
    if (e.defaultPrevented) return; // handled by the thumbnail list
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = hasFiles(e) ? "copy" : "none";
  });
  window.addEventListener("drop", (e) => {
    if (e.defaultPrevented) return;
    e.preventDefault();
    hideOverlay();
    if (hasFiles(e) && e.dataTransfer) void addFiles([...e.dataTransfer.files]);
  });
  window.addEventListener("dragend", hideOverlay);

  dom.clear.addEventListener("click", () => {
    store.get().images.forEach(releaseImage);
    store.update({ importStatus: NO_STATUS, exportStatus: NO_STATUS });
    setImages(store, []);
    dom.fileInput.focus();
  });
}

function wireUnloadGuard(store: Store<AppState>): void {
  // Photos are only kept in memory (ADR 0002): warn before they get lost.
  window.addEventListener("beforeunload", (e) => {
    if (store.get().images.length === 0) return;
    e.preventDefault();
    e.returnValue = ""; // older browsers need this to show the dialog
  });
}

/* ---------- thumbnails ---------- */

function wireThumbs(store: Store<AppState>, dom: Dom): void {
  const focusThumbButton = (action: string, index: number) =>
    requestAnimationFrame(() =>
      dom.thumbs
        .querySelector<HTMLButtonElement>(`button[data-action="${action}"][data-index="${index}"]`)
        ?.focus(),
    );

  dom.thumbs.addEventListener("click", (e) => {
    const button = (e.target as Element | null)?.closest<HTMLButtonElement>("button[data-action]");
    if (!button) return;
    const index = Number(button.dataset.index);
    const { images } = store.get();
    if (button.dataset.action === "remove") {
      const item = images[index];
      if (item) releaseImage(item);
      const rest = images.filter((_, i) => i !== index);
      setImages(store, rest);
      // keep the keyboard position: next photo, else previous one, else the file picker
      if (rest.length === 0) dom.fileInput.focus();
      else focusThumbButton("remove", Math.min(index, rest.length - 1));
    } else {
      const to = button.dataset.action === "left" ? index - 1 : index + 1;
      setImages(store, moveItem(images, index, to));
      const atEdge = to === 0 || to === images.length - 1;
      focusThumbButton(
        atEdge ? (button.dataset.action === "left" ? "right" : "left") : button.dataset.action!,
        to,
      );
    }
  });

  // Reordering via HTML5 drag & drop (desktop); touch devices use the arrow buttons.
  let dragFrom: number | null = null;
  dom.thumbs.addEventListener("dragstart", (e) => {
    const li = (e.target as Element | null)?.closest<HTMLLIElement>("li[data-index]");
    if (!li || !e.dataTransfer) return;
    dragFrom = Number(li.dataset.index);
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", String(dragFrom));
    li.classList.add("is-dragging");
  });
  dom.thumbs.addEventListener("dragover", (e) => {
    if (dragFrom === null) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
    const li = (e.target as Element | null)?.closest<HTMLLIElement>("li[data-index]");
    dom.thumbs.querySelectorAll(".is-target").forEach((n) => n.classList.remove("is-target"));
    li?.classList.add("is-target");
  });
  dom.thumbs.addEventListener("drop", (e) => {
    if (dragFrom === null) return;
    e.preventDefault();
    const li = (e.target as Element | null)?.closest<HTMLLIElement>("li[data-index]");
    const from = dragFrom;
    dragFrom = null;
    if (li) setImages(store, moveItem(store.get().images, from, Number(li.dataset.index)));
  });
  dom.thumbs.addEventListener("dragend", () => {
    dragFrom = null;
    dom.thumbs
      .querySelectorAll(".is-target, .is-dragging")
      .forEach((n) => n.classList.remove("is-target", "is-dragging"));
  });
}

const SIZE_SYMBOLS: Record<SizeId, string> = { small: "−", normal: "", large: "+", highlight: "★" };
const SIZE_LABELS: Record<SizeId, MessageKey> = {
  small: "size.small",
  normal: "size.normal",
  large: "size.large",
  highlight: "size.highlight",
};

/** Small labels on a thumbnail: chosen format and importance level. */
function thumbBadges(s: AppState, img: ImageItem, t: T): HTMLElement {
  const a = adjOf(s, img.id);
  const badges: HTMLElement[] = [];
  if (a.aspect !== "original") badges.push(el("span", { class: "thumb-badge" }, a.aspect));
  if (a.size !== "normal")
    badges.push(
      el(
        "span",
        { class: "thumb-badge thumb-size", title: t(SIZE_LABELS[a.size]), "data-size": a.size },
        SIZE_SYMBOLS[a.size],
      ),
    );
  return el("span", { class: "thumb-badges" }, ...badges);
}

function thumbImage(img: ImageItem, rotation: number): HTMLImageElement {
  const node = el("img", { src: img.thumbUrl, alt: img.name });
  // the square thumbnail of the centre turns along with the photo (CSSOM: allowed by the CSP)
  if (rotation) node.style.transform = `rotate(${rotation}deg)`;
  return node;
}

function renderThumbs(s: AppState, dom: Dom, t: T): void {
  const { images } = s;
  const items = images.map((img, i) => {
    const n = i + 1;
    const button = (action: string, label: string, text: string, disabled = false) => {
      const b = el(
        "button",
        {
          type: "button",
          class: "icon-button",
          "data-action": action,
          "data-index": String(i),
          "aria-label": label,
          title: label,
        },
        text,
      );
      b.disabled = disabled;
      return b;
    };
    return el(
      "li",
      { class: "thumb", draggable: "true", "data-index": String(i), title: img.name },
      thumbImage(img, adjOf(s, img.id).rotation),
      el("span", { class: "thumb-index", "aria-hidden": "true" }, String(n)),
      thumbBadges(s, img, t),
      el(
        "div",
        { class: "thumb-actions" },
        button("left", t("images.moveLeft", { n }), "←", i === 0),
        button("remove", t("images.remove", { n }), "✕"),
        button("right", t("images.moveRight", { n }), "→", i === images.length - 1),
      ),
    );
  });
  dom.thumbs.replaceChildren(...items);
}

/* ---------- options ---------- */

function wireOptions(store: Store<AppState>, dom: Dom): void {
  document
    .querySelectorAll<HTMLInputElement>('input[name="format"]')
    .forEach((input) =>
      input.addEventListener("change", () => store.update({ format: input.value as FormatId })),
    );
  document
    .querySelectorAll<HTMLInputElement>('input[name="corners"]')
    .forEach((input) =>
      input.addEventListener("change", () => store.update({ rounded: input.value === "rounded" })),
    );
  dom.gap.addEventListener("input", () => store.update({ gapPercent: Number(dom.gap.value) }));
  dom.shuffle.addEventListener("click", () =>
    store.update((s) => {
      const tree = treeFor(s);
      return {
        seed: (Math.random() * 2 ** 32) >>> 0,
        avoid: tree ? { key: searchKey(s), signature: treeSignature(tree) } : null,
      };
    }),
  );

  // Frame colour radios live in several containers; listen on the document.
  document.addEventListener("change", (e) => {
    const input = e.target;
    if (!(input instanceof HTMLInputElement) || input.name !== "frame") return;
    const choice = parseChoice(input.value, store.get().customHex);
    if (choice) store.update({ frame: choice });
  });

  const setCustom = (hex: string) =>
    store.update({ customHex: hex, frame: { kind: "custom", hex } });
  // Clicking the colour well or its label opens the system colour picker and selects
  // the custom colour right away.
  dom.customColor.addEventListener("click", () => setCustom(dom.customColor.value));
  dom.customColor.addEventListener("input", () => setCustom(dom.customColor.value));
  dom.customHex.addEventListener("input", () => {
    const raw = dom.customHex.value.trim();
    const hex = (raw.startsWith("#") ? raw : `#${raw}`).toLowerCase();
    const valid = /^#[0-9a-f]{6}$/.test(hex);
    dom.customHex.setAttribute("aria-invalid", String(!valid));
    if (valid) setCustom(hex);
  });
  dom.customHex.addEventListener("blur", () => {
    dom.customHex.value = store.get().customHex;
    dom.customHex.removeAttribute("aria-invalid");
  });
}

function swatch(choice: FrameColorChoice, hex: string, label: string, showText = false) {
  const input = el("input", { type: "radio", name: "frame", value: choiceKey(choice) });
  const dot = el("span", { class: "swatch-dot", "aria-hidden": "true" });
  dot.style.backgroundColor = hex; // CSSOM, allowed by the CSP (no inline style attribute)
  return el(
    "label",
    { class: "swatch", title: label },
    input,
    dot,
    el("span", { class: showText ? "swatch-text" : "visually-hidden" }, label),
  );
}

const PRESET_LABELS: Record<PresetId, MessageKey> = {
  white: "color.white",
  cream: "color.cream",
  grey: "color.grey",
  black: "color.black",
};
const SUGGESTION_LABELS: Record<SuggestionId, MessageKey> = {
  light: "color.light",
  dark: "color.dark",
  accent: "color.accent",
};

/** Rebuilds the swatches; only when photos or language change (keeps keyboard focus). */
function renderSwatches(s: AppState, dom: Dom, t: T): void {
  dom.presetSwatches.replaceChildren(
    ...(Object.keys(PRESET_COLORS) as PresetId[]).map((id) =>
      swatch({ kind: "preset", id }, PRESET_COLORS[id], t(PRESET_LABELS[id])),
    ),
  );
  const { palette, suggestions } = colorInfo(s.images);
  dom.suggestedHint.hidden = suggestions !== null;
  dom.suggestedSwatches.replaceChildren(
    ...(suggestions
      ? (Object.keys(SUGGESTION_LABELS) as SuggestionId[]).map((id) =>
          swatch({ kind: "suggested", id }, suggestions[id], t(SUGGESTION_LABELS[id]), true),
        )
      : []),
  );
  dom.paletteGroup.hidden = palette.length === 0;
  dom.paletteSwatches.replaceChildren(
    ...palette.map((p) =>
      swatch({ kind: "palette", hex: p.hex }, p.hex, t("color.paletteItem", { hex: p.hex })),
    ),
  );
}

/** Pushes the state into all form controls. Also undoes form state restored by the browser. */
function syncControls(s: AppState, dom: Dom, t: T): void {
  const n = s.images.length;
  dom.imageCount.textContent =
    n === 0 ? "" : n === 1 ? t("images.countOne") : t("images.count", { n });
  dom.thumbsFooter.hidden = n === 0;
  document.body.classList.toggle("has-images", n > 0);
  dom.dropzone.classList.toggle("is-compact", n > 0);
  dom.dropTitle.textContent = n > 0 ? t("drop.add") : t("drop.title");

  document.querySelectorAll<HTMLInputElement>('input[name="format"]').forEach((i) => {
    i.checked = i.value === s.format;
  });
  document.querySelectorAll<HTMLInputElement>('input[name="corners"]').forEach((i) => {
    i.checked = i.value === (s.rounded ? "rounded" : "sharp");
  });
  const frameKey = choiceKey(s.frame);
  document.querySelectorAll<HTMLInputElement>('input[name="frame"]').forEach((i) => {
    i.checked = i.value === frameKey;
  });

  dom.gap.value = String(s.gapPercent);
  const eff = Math.round(gapOf(s) * 1000) / 10;
  const fmt = (v: number) => v.toLocaleString(s.locale, { maximumFractionDigits: 1 });
  dom.gapOutput.textContent =
    eff < s.gapPercent ? t("options.gapCapped", { value: fmt(eff), n }) : `${fmt(s.gapPercent)} %`;

  if (dom.customColor.value !== s.customHex) dom.customColor.value = s.customHex;
  if (document.activeElement !== dom.customHex) dom.customHex.value = s.customHex;

  dom.exportSize.value = String(s.exportEdge);
  dom.exportType.value = s.exportType;
  dom.shuffle.disabled = n < 2;
  dom.previewHint.hidden = n === 0;
  syncPhotoPanel(s, dom, t);
  dom.download.disabled = n === 0 || s.exporting;
  dom.share.disabled = n === 0 || s.exporting;
  renderStatus(dom.importStatus, s.importStatus, t);
  renderStatus(dom.exportStatus, s.exportStatus, t);
}

function syncPhotoPanel(s: AppState, dom: Dom, t: T): void {
  const index = s.images.findIndex((i) => i.id === s.selected);
  dom.photoPanel.hidden = index < 0;
  const item = s.images[index];
  if (!item) return;
  const a = adjOf(s, item.id);
  dom.photoTitle.textContent = t("photo.title", { n: index + 1 });
  dom.photoSizes.querySelectorAll<HTMLInputElement>("input").forEach((i) => {
    i.checked = i.value === a.size;
  });
  dom.photoAspects.querySelectorAll<HTMLInputElement>("input").forEach((i) => {
    i.checked = i.value === a.aspect;
  });
  // keep the slider untouched while it is being dragged, but always when the photo changes
  if (document.activeElement !== dom.photoZoom || dom.photoPanel.dataset.photo !== item.id)
    dom.photoZoom.value = String(a.zoom);
  dom.photoPanel.dataset.photo = item.id;
  dom.photoZoomOutput.textContent = `${a.zoom.toLocaleString(s.locale, { maximumFractionDigits: 1 })}×`;
  dom.photoReset.disabled = a.zoom === 1 && a.focus.x === CENTER.x && a.focus.y === CENTER.y;
}

/* ---------- preview ---------- */

/** The arrangement currently visible in the preview (photo ids and their cells). */
let drawnPreview: { ids: readonly string[]; cells: readonly Cell[] } = { ids: [], cells: [] };

function drawPreview(s: AppState, dom: Dom): void {
  const { stage, preview: canvas, empty } = dom;
  empty.hidden = s.images.length > 0;
  canvas.hidden = s.images.length === 0;
  if (s.images.length === 0) {
    drawnPreview = { ids: [], cells: [] };
    return;
  }

  const style = getComputedStyle(stage);
  const availW = stage.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
  const availH =
    stage.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
  const aspect = formatAspect(s.format);
  const cssW = Math.max(1, Math.min(availW, availH * aspect));
  const cssH = cssW / aspect;
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  const width = Math.round(cssW * dpr);
  const height = Math.round(cssH * dpr);

  canvas.style.width = `${cssW}px`;
  canvas.style.height = `${cssH}px`;
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const frameColor = frameColorOf(s);
  renderCollage(ctx, {
    width,
    height,
    cells: cellsFor(s),
    images: s.images.map((i) => ({
      source: i.preview,
      width: i.preview.width,
      height: i.preview.height,
    })),
    frameColor,
    cornerRadius: s.rounded ? ROUNDED_RADIUS : 0,
    focus: focusList(s),
    zoom: zoomList(s),
    rotation: rotationList(s),
  });
  // the photo being adjusted (preview only, never exported)
  const selected = s.selected ? s.images.findIndex((i) => i.id === s.selected) : -1;
  const cell = cellsFor(s)[selected];
  if (cell) drawSelection(ctx, cell, width, height, s.rounded ? ROUNDED_RADIUS : 0, dpr);
  drawnPreview = { ids: s.images.map((i) => i.id), cells: cellsFor(s) };
  // for e2e tests and debugging
  canvas.dataset.frameColor = frameColor;
  canvas.dataset.selected = cell ? String(selected) : "";
  canvas.dataset.cells = JSON.stringify(
    cellsFor(s).map((c) => [c.x, c.y, c.w, c.h].map((v) => Math.round(v * 1e4) / 1e4)),
  );
  const tree = treeFor(s);
  canvas.dataset.layout = tree ? treeSignature(tree) : "";
}

/* ---------- adjusting photos: format, zoom, visible part (ADR 0017, 0018) ---------- */

/** Small steps for the arrow keys, large ones with Shift (CSS pixels). */
const KEY_STEP = 8;
const KEY_STEP_LARGE = 40;
const KEY_ZOOM = 1.25;
const DOUBLE_TAP_MS = 350;
const TAP_SLOP_PX = 6;

/** Safari's non-standard trackpad pinch events. */
interface GestureEvent extends UIEvent {
  scale: number;
  clientX: number;
  clientY: number;
}

function wirePhotoAdjusting(store: Store<AppState>, dom: Dom): void {
  const canvas = dom.preview;

  /** Geometry of a photo's cell in client (CSS) pixels. */
  const cellBox = (s: AppState, index: number) => {
    const cell = cellsFor(s)[index];
    const item = s.images[index];
    if (!cell || !item) return null;
    const rect = canvas.getBoundingClientRect();
    return {
      item,
      index,
      left: rect.left + cell.x * rect.width,
      top: rect.top + cell.y * rect.height,
      w: cell.w * rect.width,
      h: cell.h * rect.height,
    };
  };
  type Box = NonNullable<ReturnType<typeof cellBox>>;

  /**
   * Photo under a point (client coordinates), looked up in the arrangement that is
   * currently *drawn*: right after a change the new layout is only drawn with the next
   * animation frame, and a click must hit the photo the user sees.
   */
  const hit = (clientX: number, clientY: number): Box | null => {
    const s = store.get();
    const rect = canvas.getBoundingClientRect();
    for (const [k, cell] of drawnPreview.cells.entries()) {
      const left = rect.left + cell.x * rect.width;
      const top = rect.top + cell.y * rect.height;
      const w = cell.w * rect.width;
      const h = cell.h * rect.height;
      if (clientX < left || clientX > left + w || clientY < top || clientY > top + h) continue;
      const index = s.images.findIndex((i) => i.id === drawnPreview.ids[k]);
      const item = s.images[index];
      return item ? { item, index, left, top, w, h } : null;
    }
    return null;
  };
  const selectedBox = () => {
    const s = store.get();
    return cellBox(
      s,
      s.images.findIndex((i) => i.id === s.selected),
    );
  };

  const adjust = (id: string, change: Partial<Adjustment>) =>
    store.update((s) => ({ adjust: { ...s.adjust, [id]: { ...adjOf(s, id), ...change } } }));
  const select = (id: string | null) => {
    if (store.get().selected !== id) store.update({ selected: id });
  };

  const panBy = (b: Box, dx: number, dy: number, from = adjOf(store.get(), b.item.id).focus) => {
    const { zoom } = adjOf(store.get(), b.item.id);
    adjust(b.item.id, {
      focus: panFocus(from, dx, dy, size(b).width, size(b).height, b.w, b.h, zoom),
    });
  };
  /** Zoom to `to`, keeping the photo point under (clientX, clientY) in place. */
  const zoomTo = (b: Box, to: number, clientX: number, clientY: number, base?: Adjustment) => {
    const a = base ?? adjOf(store.get(), b.item.id);
    const zoom = clampZoom(to);
    const ax = Math.min(1, Math.max(0, (clientX - b.left) / b.w));
    const ay = Math.min(1, Math.max(0, (clientY - b.top) / b.h));
    adjust(b.item.id, {
      zoom,
      focus: zoomAt(a.focus, a.zoom, zoom, ax, ay, size(b).width, size(b).height, b.w / b.h),
    });
  };
  const resetView = (id: string) => adjust(id, { focus: CENTER, zoom: 1 });
  const size = (b: Box) => photoSize(store.get(), b.item);
  /** Quarter turn; the chosen photo point stays in focus. */
  const rotate = (id: string, direction: 1 | -1) => {
    const a = adjOf(store.get(), id);
    adjust(id, { rotation: turn(a.rotation, direction), focus: rotateFocus(a.focus, direction) });
  };

  // ---- pointer: mouse, touch, pen. One pointer drags, two pointers pinch-zoom.
  const pointers = new Map<number, { x: number; y: number }>();
  let gesture:
    | { kind: "drag"; box: Box; pointer: number; x: number; y: number; from: Focus; moved: boolean }
    | { kind: "pinch"; box: Box; base: Adjustment; dist: number; midX: number; midY: number }
    | null = null;
  let lastTap: { id: string; time: number } | null = null;

  const startDrag = (box: Box, pointer: number, moved = false) => {
    const p = pointers.get(pointer);
    if (!p) return;
    gesture = {
      kind: "drag",
      box,
      pointer,
      x: p.x,
      y: p.y,
      from: adjOf(store.get(), box.item.id).focus,
      moved,
    };
  };
  const twoPointers = () => {
    const [a, b] = [...pointers.values()];
    return a && b
      ? {
          dist: Math.hypot(a.x - b.x, a.y - b.y) || 1,
          midX: (a.x + b.x) / 2,
          midY: (a.y + b.y) / 2,
        }
      : null;
  };

  canvas.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    if (pointers.size === 0) {
      const box = hit(e.clientX, e.clientY);
      if (!box) {
        e.preventDefault(); // no focus change: that would select the first photo again
        select(null); // click on the frame ends the selection
        return;
      }
      select(box.item.id);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      startDrag(box, e.pointerId);
    } else if (pointers.size === 1 && gesture) {
      // second finger: pinch the photo the first finger is on
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const two = twoPointers();
      if (two)
        gesture = {
          kind: "pinch",
          box: gesture.box,
          base: adjOf(store.get(), gesture.box.item.id),
          ...two,
        };
    } else return;
    e.preventDefault();
    // Keeps receiving moves when the finger leaves the canvas. Not available for every
    // pointer (e.g. synthetic ones); gestures still work inside the canvas then.
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    canvas.classList.add("is-panning");
  });

  canvas.addEventListener("pointermove", (e) => {
    if (!pointers.has(e.pointerId)) {
      if (pointers.size === 0)
        canvas.classList.toggle("can-pan", hit(e.clientX, e.clientY) !== null);
      return;
    }
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (gesture?.kind === "drag" && e.pointerId === gesture.pointer) {
      const dx = e.clientX - gesture.x;
      const dy = e.clientY - gesture.y;
      if (Math.hypot(dx, dy) > TAP_SLOP_PX) gesture.moved = true;
      // always relative to the start, so rounding errors do not add up
      panBy(gesture.box, dx, dy, gesture.from);
    } else if (gesture?.kind === "pinch") {
      const two = twoPointers();
      if (!two) return;
      const g = gesture;
      zoomTo(g.box, g.base.zoom * (two.dist / g.dist), g.midX, g.midY, g.base);
      // moving both fingers together also moves the photo
      panBy(g.box, two.midX - g.midX, two.midY - g.midY, adjOf(store.get(), g.box.item.id).focus);
      g.base = adjOf(store.get(), g.box.item.id);
      g.dist = two.dist;
      g.midX = two.midX;
      g.midY = two.midY;
    }
  });

  const end = (e: PointerEvent) => {
    if (!pointers.delete(e.pointerId)) return;
    if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
    if (gesture?.kind === "pinch") {
      // one finger left: continue dragging with it; never count a pinch as a tap
      const [rest] = pointers.keys();
      if (rest !== undefined) startDrag(gesture.box, rest, true);
      else gesture = null;
      lastTap = null;
    } else if (gesture?.kind === "drag" && pointers.size === 0) {
      const { box, moved } = gesture;
      gesture = null;
      // pointercancel: the browser took over the gesture (e.g. a system gesture)
      if (moved || e.type === "pointercancel") lastTap = null;
      else if (lastTap?.id === box.item.id && e.timeStamp - lastTap.time < DOUBLE_TAP_MS) {
        // double click / double tap resets zoom and visible part
        resetView(box.item.id);
        lastTap = null;
      } else lastTap = { id: box.item.id, time: e.timeStamp };
    }
    if (pointers.size === 0) canvas.classList.remove("is-panning");
  };
  canvas.addEventListener("pointerup", end);
  canvas.addEventListener("pointercancel", end);

  // ---- Ctrl + wheel: mouse wheel zoom and trackpad pinch (Chrome, Edge, Firefox).
  // A plain wheel keeps scrolling the page.
  canvas.addEventListener(
    "wheel",
    (e) => {
      if (!e.ctrlKey) return;
      const box = hit(e.clientX, e.clientY);
      if (!box) return;
      e.preventDefault();
      select(box.item.id);
      const delta = Math.max(-50, Math.min(50, e.deltaY * (e.deltaMode === 1 ? 16 : 1)));
      zoomTo(
        box,
        adjOf(store.get(), box.item.id).zoom * Math.exp(-delta * 0.01),
        e.clientX,
        e.clientY,
      );
    },
    { passive: false },
  );

  // ---- Safari trackpad pinch (gesture events); touch pinches use pointer events above.
  let safari: { box: Box; base: Adjustment; x: number; y: number } | null = null;
  canvas.addEventListener("gesturestart", (event) => {
    const e = event as GestureEvent;
    if (pointers.size > 0) return;
    const box = hit(e.clientX, e.clientY);
    if (!box) return;
    e.preventDefault();
    select(box.item.id);
    safari = { box, base: adjOf(store.get(), box.item.id), x: e.clientX, y: e.clientY };
  });
  canvas.addEventListener("gesturechange", (event) => {
    const e = event as GestureEvent;
    if (!safari) return;
    e.preventDefault();
    zoomTo(safari.box, safari.base.zoom * e.scale, safari.x, safari.y, safari.base);
  });
  canvas.addEventListener("gestureend", () => {
    safari = null;
  });

  // ---- keyboard: the preview is focusable
  let skipAutoSelect = false;
  /** Returns the focus to the preview without selecting a photo again. */
  const focusPreview = () => {
    skipAutoSelect = true;
    canvas.focus();
    skipAutoSelect = false;
  };
  canvas.addEventListener("focus", () => {
    if (skipAutoSelect) return;
    // Clicks on the preview never move the focus (pointerdown prevents it), so this is
    // keyboard focus: start with the first photo.
    const s = store.get();
    if (!s.selected && s.images[0]) select(s.images[0].id);
  });
  canvas.addEventListener("keydown", (e) => {
    const box = selectedBox();
    const { images } = store.get();
    if (!box) {
      if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Enter"].includes(e.key)) return;
      if (!images[0]) return;
      select(images[0].id); // any navigation key starts with the first photo
      e.preventDefault();
      return;
    }
    const step = e.shiftKey ? KEY_STEP_LARGE : KEY_STEP;
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    const move = moves[e.key];
    const centre = (b: Box) => [b.left + b.w / 2, b.top + b.h / 2] as const;
    const zoom = adjOf(store.get(), box.item.id).zoom;
    if (move) panBy(box, move[0], move[1]);
    else if (e.key === "+" || e.key === "=") zoomTo(box, zoom * KEY_ZOOM, ...centre(box));
    else if (e.key === "-" || e.key === "_") zoomTo(box, zoom / KEY_ZOOM, ...centre(box));
    else if (e.key === "0") resetView(box.item.id);
    else if (e.key === "r" || e.key === "R") rotate(box.item.id, e.shiftKey ? -1 : 1);
    else if (e.key === "Enter") {
      const next = images[(box.index + (e.shiftKey ? images.length - 1 : 1)) % images.length];
      if (next) select(next.id);
    } else if (e.key === "Escape") select(null);
    else return;
    e.preventDefault();
  });

  // ---- photo panel
  dom.photoAspects.replaceChildren(
    ...ASPECT_IDS.map((id) => {
      const input = el("input", { type: "radio", name: "photo-aspect", value: id });
      const shape = el("i", { class: "shape", "aria-hidden": "true" });
      const preset = ASPECT_PRESETS[id];
      if (preset) {
        const scale = 22 / Math.max(preset[0], preset[1]);
        shape.style.width = `${Math.round(preset[0] * scale)}px`;
        shape.style.height = `${Math.round(preset[1] * scale)}px`;
      } else shape.classList.add("shape-original");
      const text = el("b", id === "original" ? { "data-i18n": "photo.original" } : {}, id);
      return el("label", {}, input, el("span", {}, shape, text));
    }),
  );
  dom.photoSizes.addEventListener("change", (e) => {
    const input = e.target;
    const id = store.get().selected;
    if (!(input instanceof HTMLInputElement) || !id) return;
    const size = parseSizeId(input.value);
    // only one main photo: withSize turns a previous one into a normal photo
    if (size) store.update((st) => ({ adjust: withSize(st.adjust, id, size) }));
  });
  dom.photoAspects.addEventListener("change", (e) => {
    const input = e.target;
    const id = store.get().selected;
    if (!(input instanceof HTMLInputElement) || !id) return;
    const aspect = parseAspectId(input.value);
    if (aspect) adjust(id, { aspect });
  });
  dom.photoZoom.addEventListener("input", () => {
    const box = selectedBox();
    if (box) zoomTo(box, Number(dom.photoZoom.value), box.left + box.w / 2, box.top + box.h / 2);
  });
  dom.photoRotateLeft.addEventListener("click", () => {
    const id = store.get().selected;
    if (id) rotate(id, -1);
  });
  dom.photoRotateRight.addEventListener("click", () => {
    const id = store.get().selected;
    if (id) rotate(id, 1);
  });
  dom.photoReset.addEventListener("click", () => {
    const id = store.get().selected;
    if (id) resetView(id);
  });
  dom.photoClose.addEventListener("click", () => {
    select(null);
    focusPreview();
  });
  dom.photoPanel.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    select(null);
    focusPreview();
  });

  // Where the panel lives: on wide screens in the sidebar next to the preview (sticky), so
  // the preview never changes size under the pointer; on phones right below the preview.
  const wide = window.matchMedia("(min-width: 861px)");
  const placePanel = () => {
    if (wide.matches) dom.sidebar.prepend(dom.photoPanel);
    else dom.previewHint.after(dom.photoPanel);
  };
  placePanel();
  wide.addEventListener("change", placePanel);

  // On a phone the panel may be scrolled away: bring it into view when a photo is picked.
  // (On larger screens preview and panel stay in view together.)
  const narrow = window.matchMedia("(max-width: 860px)");
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  store.subscribe((s, prev) => {
    if (!s.selected || s.selected === prev.selected || !narrow.matches) return;
    requestAnimationFrame(() => {
      const r = dom.photoPanel.getBoundingClientRect();
      if (r.bottom > window.innerHeight || r.top < 0)
        dom.photoPanel.scrollIntoView({
          block: "nearest",
          behavior: reducedMotion.matches ? "auto" : "smooth",
        });
    });
  });
}

/* ---------- export, share, copy ---------- */

function wireExport(store: Store<AppState>, dom: Dom, t: T): void {
  const mode: "share" | "copy" | "none" = canShareFiles()
    ? "share"
    : canCopyImage()
      ? "copy"
      : "none";
  dom.share.hidden = mode === "none";
  dom.share.dataset.mode = mode;
  if (mode === "copy") {
    dom.shareLabel.dataset.i18n = "export.copy";
    dom.share.dataset.i18nTitle = "export.copyTitle";
  }

  dom.exportSize.addEventListener("change", () => {
    const edge = EXPORT_LONG_EDGES.find((e) => e === Number(dom.exportSize.value));
    if (edge) store.update({ exportEdge: edge });
  });
  dom.exportType.addEventListener("change", () =>
    store.update({ exportType: dom.exportType.value === "png" ? "png" : "jpeg" }),
  );

  const begin = () =>
    store.update({ exporting: true, exportStatus: status(false, { key: "export.working" }) });
  const end = (st: Status = NO_STATUS) => store.update({ exporting: false, exportStatus: st });

  dom.download.addEventListener("click", async () => {
    const s = store.get();
    if (s.images.length === 0 || s.exporting) return;
    begin();
    try {
      downloadBlob(await renderToBlob(exportJob(s)), exportFilename(s.exportType, new Date()));
      end();
    } catch (err) {
      console.error(err);
      end(status(true, { key: "export.failed" }));
    }
  });

  // Sharing needs a fresh user gesture. Rendering can take longer than the browser
  // allows, so a rendered blob is kept: if the first tap times out, the second tap
  // shares the ready blob immediately (ADR 0010).
  let ready: { key: string; blob: Blob; name: string } | null = null;

  const share = async () => {
    const s = store.get();
    const key = exportKey(s);
    if (ready?.key === key) {
      const { blob, name } = ready;
      try {
        const outcome = await shareBlob(blob, name, t("app.title"));
        end(outcome === "needs-gesture" ? status(false, { key: "export.shareReady" }) : NO_STATUS);
      } catch (err) {
        console.error(err);
        end(status(true, { key: "export.shareFailed" }));
      }
      return;
    }
    begin();
    try {
      const blob = await renderToBlob(exportJob(s));
      ready = { key, blob, name: exportFilename(s.exportType, new Date()) };
      const outcome = await shareBlob(blob, ready.name, t("app.title"));
      end(outcome === "needs-gesture" ? status(false, { key: "export.shareReady" }) : NO_STATUS);
    } catch (err) {
      console.error(err);
      end(status(true, { key: "export.shareFailed" }));
    }
  };

  const copy = async () => {
    const s = store.get();
    begin();
    try {
      // The clipboard only takes PNG. Pass the pending blob so that the clipboard call
      // itself happens inside the click handler.
      await copyImage(renderToBlob(exportJob(s, "png")));
      end(status(false, { key: "export.copied" }));
    } catch (err) {
      console.error(err);
      end(status(true, { key: "export.copyFailed" }));
    }
  };

  dom.share.addEventListener("click", () => {
    const s = store.get();
    if (s.images.length === 0 || s.exporting) return;
    void (mode === "share" ? share() : copy());
  });
}
