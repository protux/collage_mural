import type { Page } from "@playwright/test";
import { addPhotos, expect, previewIdle, test } from "./helpers";

const SIX = [
  { w: 600, h: 400, color: "#d24b2a" },
  { w: 400, h: 600, color: "#2a7fd2" },
  { w: 500, h: 500, color: "#2ad27f" },
  { w: 600, h: 400, color: "#d2c22a" },
  { w: 400, h: 600, color: "#7f2ad2" },
  { w: 600, h: 400, color: "#2ad2c8" },
];

/** Cells of the preview (normalised), from the data-cells test hook. */
async function cells(page: Page): Promise<number[][]> {
  await previewIdle(page);
  return JSON.parse((await page.locator("#preview").getAttribute("data-cells"))!);
}

/** Area of photo `i` relative to the mean area of the others. */
async function relativeArea(page: Page, i: number) {
  const all = await cells(page);
  const area = (c: number[]) => c[2]! * c[3]!;
  const others = all.filter((_, k) => k !== i);
  return area(all[i]!) / (others.reduce((s, c) => s + area(c), 0) / others.length);
}

async function clickPhoto(page: Page, i: number) {
  const box = (await page.locator("#preview").boundingBox())!;
  const [x, y, w, h] = (await cells(page))[i]!;
  await page.mouse.click(box.x + (x! + w! / 2) * box.width, box.y + (y! + h! / 2) * box.height);
  await expect(page.locator("#photo-title")).toHaveText(`Foto ${i + 1}`);
}

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await addPhotos(page, SIX);
});

test("a main photo gets clearly more room; its thumbnail shows a star", async ({ page }) => {
  await clickPhoto(page, 2);
  await expect(page.getByRole("radio", { name: "Normal" })).toBeChecked();
  await page.getByRole("radio", { name: "Hauptfoto" }).check();
  await expect.poll(() => relativeArea(page, 2)).toBeGreaterThan(2);
  await expect(page.locator("#thumbs li").nth(2).locator(".thumb-size")).toHaveText("★");
});

test("there is only one main photo", async ({ page }) => {
  await clickPhoto(page, 0);
  await page.getByRole("radio", { name: "Hauptfoto" }).check();
  await expect(page.locator(".thumb-size")).toHaveCount(1);

  await clickPhoto(page, 3);
  await page.getByRole("radio", { name: "Hauptfoto" }).check();
  await expect(page.locator('.thumb-size[data-size="highlight"]')).toHaveCount(1);
  await expect(page.locator("#thumbs li").nth(3).locator(".thumb-size")).toHaveText("★");

  // the former main photo is a normal photo again
  await clickPhoto(page, 0);
  await expect(page.getByRole("radio", { name: "Normal" })).toBeChecked();
});

test("small and large photos change their share of the area", async ({ page }) => {
  // the currently largest photo, so that "small" has a visible effect
  const shares = await Promise.all(SIX.map((_, i) => relativeArea(page, i)));
  const i = shares.indexOf(Math.max(...shares));
  await clickPhoto(page, i);
  await page.getByRole("radio", { name: "Klein" }).check();
  await expect.poll(() => relativeArea(page, i)).toBeLessThan(Math.min(0.7, shares[i]! * 0.6));
  await expect(page.locator("#thumbs li").nth(i).locator(".thumb-size")).toHaveText("−");

  await page.getByRole("radio", { name: "Groß" }).check();
  await expect.poll(() => relativeArea(page, i)).toBeGreaterThan(1.4);
  await expect(page.locator("#thumbs li").nth(i).locator(".thumb-size")).toHaveText("+");
});

test("'small' never makes a photo larger than it was", async ({ page }) => {
  // the currently smallest photo: making it "small" must not enlarge it
  const shares = await Promise.all(SIX.map((_, i) => relativeArea(page, i)));
  const i = shares.indexOf(Math.min(...shares));
  await clickPhoto(page, i);
  await page.getByRole("radio", { name: "Klein" }).check();
  await expect(page.locator("#thumbs li").nth(i).locator(".thumb-size")).toHaveText("−");
  expect(await relativeArea(page, i)).toBeLessThanOrEqual(Math.max(shares[i]!, 0.5) * 1.05);
});

test("the level survives a new arrangement and is not part of resetting the crop", async ({
  page,
}) => {
  await clickPhoto(page, 1);
  await page.getByRole("radio", { name: "Hauptfoto" }).check();
  await expect.poll(() => relativeArea(page, 1)).toBeGreaterThan(2);
  await page.locator("#photo-zoom").fill("2");
  await page.getByRole("button", { name: "Ausschnitt zurücksetzen" }).click();
  await expect(page.getByRole("radio", { name: "Hauptfoto" })).toBeChecked();

  await page.getByRole("button", { name: "Neu anordnen" }).click();
  await expect.poll(() => relativeArea(page, 1)).toBeGreaterThan(2);
});

test("a click selects the photo that is visible, even before the new layout is drawn", async ({
  page,
}) => {
  // Slow device, made deterministic: while `__holdFrames` is set, animation frames are
  // queued, so the preview keeps showing the previous arrangement until they are released.
  await page.addInitScript(() => {
    const raf = window.requestAnimationFrame.bind(window);
    const queue: FrameRequestCallback[] = [];
    const w = window as unknown as { __holdFrames: boolean; __releaseFrames: () => void };
    w.__holdFrames = false;
    w.__releaseFrames = () => {
      w.__holdFrames = false;
      for (const cb of queue.splice(0)) raf(cb);
    };
    window.requestAnimationFrame = (cb) => {
      if (!w.__holdFrames) return raf(cb);
      queue.push(cb);
      return 0;
    };
  });
  await page.goto("/");
  await addPhotos(page, SIX);
  await clickPhoto(page, 0);
  const drawn = await cells(page); // what the user sees right now
  await page.evaluate(() => {
    (window as unknown as { __holdFrames: boolean }).__holdFrames = true;
  });
  await page.getByRole("radio", { name: "Hauptfoto" }).check(); // rearranges, not drawn yet
  await expect(page.locator("#preview")).toHaveAttribute("data-pending", "true");
  expect(await page.locator("#preview").getAttribute("data-cells")).toBe(JSON.stringify(drawn));

  // click photo 4 where it is visible now
  const box = (await page.locator("#preview").boundingBox())!;
  const [x, y, w, h] = drawn[3]!;
  await page.mouse.click(box.x + (x! + w! / 2) * box.width, box.y + (y! + h! / 2) * box.height);
  await expect(page.locator("#photo-title")).toHaveText("Foto 4");

  // once drawn, the new arrangement shows photo 1 as the main photo
  await page.evaluate(() =>
    (window as unknown as { __releaseFrames: () => void }).__releaseFrames(),
  );
  await previewIdle(page);
  expect(await relativeArea(page, 0)).toBeGreaterThan(1.5);
});
