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
import { CENTER, panFocus, type Focus } from "../core/geometry";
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

const aspectsOf = (s: AppState) => s.images.map((i) => i.width / i.height);
const gapOf = (s: AppState) => effectiveGap(s.gapPercent / 100, s.images.length);
/** Inputs that require a new layout search. The frame width is not one of them. */
const searchKey = (s: AppState) => `${idsKey(s.images)}|${s.format}`;
const avoidFor = (s: AppState) => (s.avoid?.key === searchKey(s) ? s.avoid.signature : "");

const treeFor = memo(
  (s: AppState) => `${searchKey(s)}|${s.seed}|${avoidFor(s)}`,
  (s: AppState): LayoutTree | null =>
    computeLayout(aspectsOf(s), {
      aspect: formatAspect(s.format),
      gap: gapOf(s),
      seed: s.seed,
      avoid: avoidFor(s),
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
const focusList = (s: AppState) => s.images.map((i) => s.focus[i.id]);

function exportJob(s: AppState, type = s.exportType): ExportJob {
  return {
    cells: cellsFor(s),
    images: s.images,
    frameColor: frameColorOf(s),
    cornerRadius: s.rounded ? ROUNDED_RADIUS : 0,
    focus: focusList(s),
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
    )}|${idsKey(s.images)}|${JSON.stringify(focusList(s))}|${frameColorOf(s)}|${s.rounded}|${s.format}|${s.exportEdge}|${type}`;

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
  wirePreviewPanning(store, dom);
  wireUnloadGuard(store);

  let frame = 0;
  const schedulePreview = () => {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      drawPreview(store.get(), dom);
    });
  };
  new ResizeObserver(schedulePreview).observe(dom.stage);

  const render = (s: AppState, prev: AppState | null) => {
    const localeChanged = !prev || prev.locale !== s.locale;
    const imagesChanged = !prev || prev.images !== s.images;
    if (localeChanged) applyTexts(s.locale);
    if (localeChanged || imagesChanged) {
      renderThumbs(s, dom, t);
      renderSwatches(s, dom, t);
    }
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
      // forget crops and selection of removed photos
      focus: Object.fromEntries(Object.entries(s.focus).filter(([id]) => ids.has(id))),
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
      el("img", { src: img.thumbUrl, alt: img.name }),
      el("span", { class: "thumb-index", "aria-hidden": "true" }, String(n)),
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
  dom.download.disabled = n === 0 || s.exporting;
  dom.share.disabled = n === 0 || s.exporting;
  renderStatus(dom.importStatus, s.importStatus, t);
  renderStatus(dom.exportStatus, s.exportStatus, t);
}

/* ---------- preview ---------- */

function drawPreview(s: AppState, dom: Dom): void {
  const { stage, preview: canvas, empty } = dom;
  empty.hidden = s.images.length > 0;
  canvas.hidden = s.images.length === 0;
  if (s.images.length === 0) return;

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
  });
  // keyboard selection, only while the preview has focus (never exported)
  const selected = s.selected ? s.images.findIndex((i) => i.id === s.selected) : -1;
  const cell = cellsFor(s)[selected];
  if (cell && document.activeElement === canvas)
    drawSelection(ctx, cell, width, height, s.rounded ? ROUNDED_RADIUS : 0, dpr);
  // for e2e tests and debugging
  canvas.dataset.frameColor = frameColor;
  canvas.dataset.selected = cell && document.activeElement === canvas ? String(selected) : "";
  const tree = treeFor(s);
  canvas.dataset.layout = tree ? treeSignature(tree) : "";
}

/* ---------- moving the visible part of a photo (ADR 0017) ---------- */

/** Small steps for the arrow keys, large ones with Shift (CSS pixels). */
const KEY_STEP = 8;
const KEY_STEP_LARGE = 40;
const DOUBLE_TAP_MS = 350;
const TAP_SLOP_PX = 6;

function wirePreviewPanning(store: Store<AppState>, dom: Dom): void {
  const canvas = dom.preview;

  /** Cell under a point (client coordinates), with the cell size in CSS pixels. */
  const hit = (clientX: number, clientY: number) => {
    const rect = canvas.getBoundingClientRect();
    const nx = (clientX - rect.left) / rect.width;
    const ny = (clientY - rect.top) / rect.height;
    const s = store.get();
    const cell = cellsFor(s).find(
      (c) => nx >= c.x && nx <= c.x + c.w && ny >= c.y && ny <= c.y + c.h,
    );
    const item = cell && s.images[cell.index];
    return cell && item ? { item, cellW: cell.w * rect.width, cellH: cell.h * rect.height } : null;
  };

  const setFocus = (id: string, focus: Focus | null) =>
    store.update((s) => {
      const next = { ...s.focus };
      if (focus) next[id] = focus;
      else delete next[id];
      return { focus: next };
    });

  const pan = (
    item: ImageItem,
    dx: number,
    dy: number,
    cellW: number,
    cellH: number,
    from?: Focus,
  ) =>
    setFocus(
      item.id,
      panFocus(
        from ?? store.get().focus[item.id] ?? CENTER,
        dx,
        dy,
        item.width,
        item.height,
        cellW,
        cellH,
      ),
    );

  // Pointer: mouse, touch and pen. The photo follows the pointer.
  let drag: {
    pointer: number;
    item: ImageItem;
    cellW: number;
    cellH: number;
    x: number;
    y: number;
    from: Focus;
    moved: boolean;
  } | null = null;
  let lastTap: { id: string; time: number } | null = null;

  canvas.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || drag) return;
    const target = hit(e.clientX, e.clientY);
    if (!target) return;
    e.preventDefault();
    // Keeps receiving moves when the finger leaves the canvas. Not available for every
    // pointer (e.g. synthetic ones); dragging still works inside the canvas then.
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    drag = {
      pointer: e.pointerId,
      ...target,
      x: e.clientX,
      y: e.clientY,
      from: store.get().focus[target.item.id] ?? CENTER,
      moved: false,
    };
    canvas.classList.add("is-panning");
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!drag) {
      canvas.classList.toggle("can-pan", hit(e.clientX, e.clientY) !== null);
      return;
    }
    if (e.pointerId !== drag.pointer) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    if (Math.hypot(dx, dy) > TAP_SLOP_PX) drag.moved = true;
    // always relative to the start, so rounding errors do not add up
    pan(drag.item, dx, dy, drag.cellW, drag.cellH, drag.from);
  });
  const end = (e: PointerEvent) => {
    if (!drag || e.pointerId !== drag.pointer) return;
    const { item, moved } = drag;
    drag = null;
    canvas.classList.remove("is-panning");
    if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
    // pointercancel: the browser took over the gesture (e.g. a system gesture)
    if (moved || e.type === "pointercancel") {
      lastTap = null;
      return;
    }
    // double click / double tap resets the photo to the centre
    if (lastTap && lastTap.id === item.id && e.timeStamp - lastTap.time < DOUBLE_TAP_MS) {
      setFocus(item.id, null);
      lastTap = null;
    } else lastTap = { id: item.id, time: e.timeStamp };
  };
  canvas.addEventListener("pointerup", end);
  canvas.addEventListener("pointercancel", end);

  // Keyboard: the preview is focusable; arrows move the marked photo, Enter picks the
  // next one (Shift+Enter the previous one), Escape resets it.
  const selectedCell = () => {
    const s = store.get();
    const index = s.images.findIndex((i) => i.id === s.selected);
    const cell = cellsFor(s)[index];
    const item = s.images[index];
    if (!cell || !item) return null;
    const rect = canvas.getBoundingClientRect();
    return { item, index, cellW: cell.w * rect.width, cellH: cell.h * rect.height };
  };
  canvas.addEventListener("focus", () => {
    const s = store.get();
    if (!s.selected && s.images[0]) store.update({ selected: s.images[0].id });
    else store.update({}); // redraw with the selection ring
  });
  canvas.addEventListener("blur", () => store.update({}));
  canvas.addEventListener("keydown", (e) => {
    const current = selectedCell();
    if (!current) return;
    const step = e.shiftKey ? KEY_STEP_LARGE : KEY_STEP;
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    const move = moves[e.key];
    if (move) {
      pan(current.item, move[0], move[1], current.cellW, current.cellH);
    } else if (e.key === "Enter") {
      const { images } = store.get();
      const next = images[(current.index + (e.shiftKey ? images.length - 1 : 1)) % images.length];
      if (next) store.update({ selected: next.id });
    } else if (e.key === "Escape") {
      setFocus(current.item.id, null);
    } else return;
    e.preventDefault();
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
