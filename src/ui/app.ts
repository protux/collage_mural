import {
  choiceKey,
  PRESET_COLORS,
  resolveFrameColor,
  type FrameColorChoice,
  type PresetId,
  type SuggestionId,
} from "../core/frameColor";
import {
  EXPORT_LONG_EDGES,
  exportFilename,
  formatAspect,
  type ExportLongEdge,
  type ExportType,
  type FormatId,
} from "../core/formats";
import { computeLayout, treeSignature, type Layout } from "../core/layout";
import { moveItem } from "../core/list";
import {
  extractPalette,
  suggestFrameColors,
  type FrameSuggestions,
  type PaletteColor,
} from "../core/palette";
import { DICTIONARIES, STORAGE_KEY, translate, type Locale, type MessageKey } from "../i18n";
import { renderCollage, ROUNDED_RADIUS, type RenderOptions } from "../render/renderCollage";
import { canShareFiles, downloadBlob, renderToBlob, shareBlob } from "./exporter";
import { filterImageFiles, loadImage, MAX_IMAGES, releaseImage } from "./imageImport";
import { createStore, initialState, type AppState, type ImageItem, type Store } from "./state";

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

/* ---------- derived data with memoisation ---------- */

interface ColorInfo {
  palette: PaletteColor[];
  suggestions: FrameSuggestions | null;
}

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

const colorInfo = memo(
  // Palette does not depend on order: key and input are sorted by id.
  (images: ImageItem[]) =>
    images
      .map((i) => i.id)
      .sort()
      .join(","),
  (images: ImageItem[]): ColorInfo => {
    if (images.length === 0) return { palette: [], suggestions: null };
    const sorted = [...images].sort((a, b) => a.id.localeCompare(b.id));
    const palette = extractPalette(sorted.map((i) => ({ data: i.sample })));
    return { palette, suggestions: suggestFrameColors(palette) };
  },
);

const layoutFor = memo(
  (s: AppState) =>
    `${s.images.map((i) => i.id).join(",")}|${s.format}|${s.gapPercent}|${s.seed}|${s.avoidLayout}`,
  (s: AppState): Layout =>
    computeLayout(
      s.images.map((i) => i.width / i.height),
      {
        aspect: formatAspect(s.format),
        gap: s.gapPercent / 100,
        seed: s.seed,
        avoid: s.avoidLayout,
      },
    ),
);

function renderOptions(s: AppState): Omit<RenderOptions, "width" | "height"> {
  const { palette, suggestions } = colorInfo(s.images);
  return {
    cells: layoutFor(s).cells,
    images: s.images.map((i) => ({ source: i.bitmap, width: i.width, height: i.height })),
    frameColor: resolveFrameColor(s.frame, suggestions, palette),
    cornerRadius: s.rounded ? ROUNDED_RADIUS : 0,
  };
}

/* ---------- app ---------- */

export function startApp(locale: Locale): void {
  const store = createStore(initialState(locale));
  const t = (key: MessageKey, params?: Record<string, string | number>) =>
    translate(store.get().locale, key, params);

  const dom = {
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
    stage: $("#stage-canvas", HTMLDivElement),
    preview: $("#preview", HTMLCanvasElement),
    empty: $("#stage-empty", HTMLParagraphElement),
    shuffle: $("#shuffle", HTMLButtonElement),
    exportSize: $("#export-size", HTMLSelectElement),
    exportType: $("#export-type", HTMLSelectElement),
    download: $("#download", HTMLButtonElement),
    share: $("#share", HTMLButtonElement),
    exportStatus: $("#export-status", HTMLParagraphElement),
  };

  wireStaticTexts(store, dom.langToggle);
  wireImport(store, dom, t);
  wireOptions(store, dom);
  wireExport(store, dom, t);

  const renderAll = (s: AppState, prev: AppState | null) => {
    const localeChanged = !prev || prev.locale !== s.locale;
    if (localeChanged) applyTexts(s.locale);
    if (localeChanged || !prev || prev.images !== s.images) renderThumbs(store, dom, t);
    if (localeChanged || !prev || prev.images !== s.images || prev.frame !== s.frame)
      renderSwatches(store, dom, t);
    syncControls(s, dom, t);
    schedulePreview();
  };

  let frame = 0;
  const schedulePreview = () => {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      drawPreview(store.get(), dom.stage, dom.preview, dom.empty);
    });
  };
  new ResizeObserver(schedulePreview).observe(dom.stage);

  store.subscribe((s, prev) => renderAll(s, prev));
  renderAll(store.get(), null);
}

type T = (key: MessageKey, params?: Record<string, string | number>) => string;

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
  document.querySelectorAll<HTMLElement>("[data-i18n-title]").forEach((node) => {
    const key = node.dataset.i18nTitle;
    if (isKey(key)) node.title = dict[key];
  });
}

function wireStaticTexts(store: Store<AppState>, toggle: HTMLButtonElement): void {
  toggle.addEventListener("click", () => {
    const locale: Locale = store.get().locale === "de" ? "en" : "de";
    try {
      localStorage.setItem(STORAGE_KEY, locale);
    } catch {
      // storage may be unavailable (private mode); the choice then lasts only this visit
    }
    store.update({ locale });
  });
}

/* ---------- import & thumbnails ---------- */

function wireImport(
  store: Store<AppState>,
  dom: {
    fileInput: HTMLInputElement;
    dropzone: HTMLLabelElement;
    overlay: HTMLDivElement;
    importStatus: HTMLParagraphElement;
    thumbs: HTMLOListElement;
    clear: HTMLButtonElement;
    [k: string]: HTMLElement;
  },
  t: T,
): void {
  const addFiles = async (files: Iterable<File>) => {
    const candidates = filterImageFiles(files);
    if (candidates.length === 0) return;
    const free = MAX_IMAGES - store.get().images.length;
    const accepted = candidates.slice(0, Math.max(0, free));
    dom.importStatus.classList.remove("error");
    dom.importStatus.textContent = t("drop.loading");
    const results = await Promise.allSettled(accepted.map(loadImage));
    const loaded: ImageItem[] = [];
    const failed: string[] = [];
    results.forEach((r, i) =>
      r.status === "fulfilled" ? loaded.push(r.value) : failed.push(accepted[i]?.name ?? "?"),
    );
    const messages: string[] = [];
    if (candidates.length > accepted.length) messages.push(t("drop.limit", { max: MAX_IMAGES }));
    if (failed.length) messages.push(`${t("drop.errors")} ${failed.join(", ")}`);
    dom.importStatus.textContent = messages.join(" ");
    dom.importStatus.classList.toggle("error", messages.length > 0);
    if (loaded.length) store.update((s) => ({ images: [...s.images, ...loaded] }));
  };

  dom.fileInput.addEventListener("change", () => {
    if (dom.fileInput.files) void addFiles([...dom.fileInput.files]);
    dom.fileInput.value = "";
  });

  // Whole-window file drop with overlay; ignores internal thumbnail drags.
  const hasFiles = (e: DragEvent) =>
    !!e.dataTransfer && [...e.dataTransfer.types].includes("Files");
  let depth = 0;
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
    if (!hasFiles(e)) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
  });
  window.addEventListener("drop", (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    depth = 0;
    dom.overlay.classList.remove("is-visible");
    if (e.dataTransfer) void addFiles([...e.dataTransfer.files]);
  });

  dom.clear.addEventListener("click", () => {
    store.get().images.forEach(releaseImage);
    dom.importStatus.textContent = "";
    store.update({ images: [] });
  });

  // Thumbnail actions (event delegation)
  dom.thumbs.addEventListener("click", (e) => {
    const button = (e.target as Element | null)?.closest<HTMLButtonElement>("button[data-action]");
    if (!button) return;
    const index = Number(button.dataset.index);
    const { images } = store.get();
    if (button.dataset.action === "remove") {
      const item = images[index];
      if (item) releaseImage(item);
      store.update({ images: images.filter((_, i) => i !== index) });
    } else {
      const to = button.dataset.action === "left" ? index - 1 : index + 1;
      store.update({ images: moveItem(images, index, to) });
      requestAnimationFrame(() =>
        dom.thumbs
          .querySelector<HTMLButtonElement>(
            `button[data-action="${button.dataset.action}"][data-index="${to}"]`,
          )
          ?.focus(),
      );
    }
  });

  // Reordering via HTML5 drag & drop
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
    const li = (e.target as Element | null)?.closest<HTMLLIElement>("li[data-index]");
    dom.thumbs.querySelectorAll(".is-target").forEach((n) => n.classList.remove("is-target"));
    li?.classList.add("is-target");
  });
  dom.thumbs.addEventListener("drop", (e) => {
    if (dragFrom === null) return;
    e.preventDefault();
    e.stopPropagation();
    const li = (e.target as Element | null)?.closest<HTMLLIElement>("li[data-index]");
    const from = dragFrom;
    dragFrom = null;
    if (li) store.update((s) => ({ images: moveItem(s.images, from, Number(li.dataset.index)) }));
  });
  dom.thumbs.addEventListener("dragend", () => {
    dragFrom = null;
    dom.thumbs
      .querySelectorAll(".is-target, .is-dragging")
      .forEach((n) => n.classList.remove("is-target", "is-dragging"));
  });
}

function renderThumbs(
  store: Store<AppState>,
  dom: { thumbs: HTMLOListElement; [k: string]: HTMLElement },
  t: T,
): void {
  const { images } = store.get();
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

function wireOptions(
  store: Store<AppState>,
  dom: {
    gap: HTMLInputElement;
    shuffle: HTMLButtonElement;
    customRadio: HTMLInputElement;
    customColor: HTMLInputElement;
    [k: string]: HTMLElement;
  },
): void {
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
      const current = layoutFor(s).tree;
      return {
        seed: (Math.random() * 2 ** 32) >>> 0,
        avoidLayout: current ? treeSignature(current) : "",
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
  dom.customColor.addEventListener("input", () => {
    const hex = dom.customColor.value;
    dom.customRadio.checked = true;
    store.update({ customHex: hex, frame: { kind: "custom", hex } });
  });
  dom.customColor.addEventListener("click", () => {
    if (store.get().frame.kind !== "custom") {
      dom.customRadio.checked = true;
      store.update({ frame: { kind: "custom", hex: store.get().customHex } });
    }
  });
}

function parseChoice(value: string, customHex: string): FrameColorChoice | null {
  const [kind, id] = value.split(":");
  if (kind === "preset" && id && id in PRESET_COLORS) return { kind, id: id as PresetId };
  if (kind === "suggested" && (id === "light" || id === "dark" || id === "accent"))
    return { kind, id: id satisfies SuggestionId };
  if (kind === "palette" && id !== undefined) return { kind, index: Number(id) };
  if (kind === "custom") return { kind, hex: customHex };
  return null;
}

function swatch(
  choice: FrameColorChoice,
  hex: string,
  label: string,
  checked: boolean,
  showText = false,
) {
  const input = el("input", { type: "radio", name: "frame", value: choiceKey(choice) });
  input.checked = checked;
  return el(
    "label",
    { class: "swatch", title: label },
    input,
    el("span", { class: "swatch-dot", style: `background:${hex}`, "aria-hidden": "true" }),
    el("span", { class: showText ? "" : "visually-hidden" }, label),
  );
}

function renderSwatches(
  store: Store<AppState>,
  dom: {
    presetSwatches: HTMLDivElement;
    suggestedSwatches: HTMLDivElement;
    suggestedHint: HTMLParagraphElement;
    paletteGroup: HTMLDivElement;
    paletteSwatches: HTMLDivElement;
    customRadio: HTMLInputElement;
    [k: string]: HTMLElement;
  },
  t: T,
): void {
  const s = store.get();
  const current = choiceKey(s.frame);
  const presetLabels: Record<PresetId, MessageKey> = {
    white: "color.white",
    cream: "color.cream",
    grey: "color.grey",
    black: "color.black",
  };
  dom.presetSwatches.replaceChildren(
    ...(Object.keys(PRESET_COLORS) as PresetId[]).map((id) => {
      const choice: FrameColorChoice = { kind: "preset", id };
      return swatch(choice, PRESET_COLORS[id], t(presetLabels[id]), choiceKey(choice) === current);
    }),
  );

  const { palette, suggestions } = colorInfo(s.images);
  const suggestionLabels: Record<SuggestionId, MessageKey> = {
    light: "color.light",
    dark: "color.dark",
    accent: "color.accent",
  };
  dom.suggestedHint.hidden = suggestions !== null;
  dom.suggestedSwatches.replaceChildren(
    ...(suggestions
      ? (Object.keys(suggestionLabels) as SuggestionId[]).map((id) => {
          const choice: FrameColorChoice = { kind: "suggested", id };
          return swatch(
            choice,
            suggestions[id],
            t(suggestionLabels[id]),
            choiceKey(choice) === current,
            true,
          );
        })
      : []),
  );

  dom.paletteGroup.hidden = palette.length === 0;
  dom.paletteSwatches.replaceChildren(
    ...palette.map((p, index) => {
      const choice: FrameColorChoice = { kind: "palette", index };
      return swatch(
        choice,
        p.hex,
        t("color.paletteItem", { hex: p.hex }),
        choiceKey(choice) === current,
      );
    }),
  );
  dom.customRadio.checked = s.frame.kind === "custom";
}

function syncControls(
  s: AppState,
  dom: {
    imageCount: HTMLSpanElement;
    thumbsFooter: HTMLDivElement;
    dropzone: HTMLLabelElement;
    dropTitle: HTMLSpanElement;
    gap: HTMLInputElement;
    gapOutput: HTMLOutputElement;
    shuffle: HTMLButtonElement;
    download: HTMLButtonElement;
    share: HTMLButtonElement;
    [k: string]: HTMLElement;
  },
  t: T,
): void {
  const n = s.images.length;
  dom.imageCount.textContent =
    n === 0 ? "" : n === 1 ? t("images.countOne") : t("images.count", { n });
  dom.thumbsFooter.hidden = n === 0;
  document.body.classList.toggle("has-images", n > 0);
  dom.dropzone.classList.toggle("is-compact", n > 0);
  dom.dropTitle.textContent = n > 0 ? t("drop.add") : t("drop.title");
  dom.gap.value = String(s.gapPercent);
  dom.gapOutput.textContent = `${s.gapPercent.toLocaleString(s.locale)} %`;
  dom.shuffle.disabled = n < 2;
  dom.download.disabled = n === 0;
  dom.share.disabled = n === 0;
}

/* ---------- preview ---------- */

function drawPreview(
  s: AppState,
  stage: HTMLDivElement,
  canvas: HTMLCanvasElement,
  empty: HTMLParagraphElement,
): void {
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
  renderCollage(ctx, { ...renderOptions(s), width, height });
  canvas.dataset.frameColor = renderOptions(s).frameColor; // for e2e tests and debugging
}

/* ---------- export ---------- */

function wireExport(
  store: Store<AppState>,
  dom: {
    exportSize: HTMLSelectElement;
    exportType: HTMLSelectElement;
    download: HTMLButtonElement;
    share: HTMLButtonElement;
    exportStatus: HTMLParagraphElement;
    [k: string]: HTMLElement;
  },
  t: T,
): void {
  dom.share.hidden = !canShareFiles();
  dom.exportSize.addEventListener("change", () => {
    const edge = Number(dom.exportSize.value);
    const valid = EXPORT_LONG_EDGES.find((e) => e === edge);
    if (valid) store.update({ exportEdge: valid satisfies ExportLongEdge });
  });
  dom.exportType.addEventListener("change", () =>
    store.update({
      exportType: dom.exportType.value === "png" ? "png" : ("jpeg" satisfies ExportType),
    }),
  );

  const run = async (deliver: (blob: Blob, name: string) => Promise<void> | void) => {
    const s = store.get();
    if (s.images.length === 0) return;
    dom.download.disabled = dom.share.disabled = true;
    dom.exportStatus.classList.remove("error");
    dom.exportStatus.textContent = t("export.working");
    try {
      const blob = await renderToBlob(renderOptions(s), s.format, s.exportEdge, s.exportType);
      await deliver(blob, exportFilename(s.exportType, new Date()));
      dom.exportStatus.textContent = "";
    } catch (err) {
      console.error(err);
      dom.exportStatus.textContent = t("export.failed");
      dom.exportStatus.classList.add("error");
    } finally {
      dom.download.disabled = dom.share.disabled = store.get().images.length === 0;
    }
  };
  dom.download.addEventListener("click", () => void run(downloadBlob));
  dom.share.addEventListener(
    "click",
    () => void run((blob, name) => shareBlob(blob, name, t("app.title"))),
  );
}
