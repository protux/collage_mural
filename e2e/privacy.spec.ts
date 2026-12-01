import { readFileSync } from "node:fs";
import { expect, test } from "./helpers";

test("footer links to the privacy policy in the current language", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Datenschutzerklärung" }).click();
  await expect(page).toHaveURL(/datenschutz\.html$/);
  await expect(page.getByRole("heading", { level: 1, name: "Datenschutzerklärung" })).toBeVisible();

  await page.goto("/");
  await page.locator("#lang-toggle").click();
  await page.getByRole("link", { name: "Privacy policy" }).click();
  await expect(page).toHaveURL(/privacy\.html$/);
  await expect(page.getByRole("heading", { level: 1, name: "Privacy policy" })).toBeVisible();
});

test("German privacy policy states what is processed and that the site transmits nothing", async ({
  page,
}) => {
  await page.goto("/datenschutz.html");
  const text = page.locator("main");
  await expect(text).toContainText("Deine Fotos verlassen nie dein Gerät.");
  await expect(text).toContainText("Die Seite selbst überträgt keine Daten.");
  await expect(text).toContainText("IP-Adresse");
  await expect(text).toContainText("GitHub");
  await expect(text).toContainText("Art. 6 Abs. 1 lit. f DSGVO");
  await expect(text).toContainText("sm-mural.locale"); // the only thing stored on the device
  await expect(page.locator("address")).toContainText("Nico Schwanebeck");
  await expect(page.locator("address a")).toHaveAttribute("href", "mailto:contact@nischwan.de");
  await expect(page.getByRole("link", { name: "English" })).toHaveAttribute(
    "href",
    "./privacy.html",
  );
  await page.getByRole("link", { name: "← Zurück zur Collage" }).click();
  await expect(page.locator("#dropzone")).toBeVisible();
});

test("English translation links back to the authoritative German version", async ({ page }) => {
  await page.goto("/privacy.html");
  await expect(page.locator("main")).toContainText("The site itself transmits no data.");
  await expect(page.getByRole("link", { name: "German version" })).toHaveAttribute(
    "href",
    "./datenschutz.html",
  );
});

test("the storage key named in the privacy policy is the one the app uses", async ({ page }) => {
  // keeps the policy honest if the key ever changes
  const source = readFileSync("src/i18n/index.ts", "utf8");
  expect(source).toContain('STORAGE_KEY = "sm-mural.locale"');
  await page.goto("/");
  await page.locator("#lang-toggle").click();
  expect(await page.evaluate(() => Object.keys(localStorage))).toEqual(["sm-mural.locale"]);
});

test("the published privacy policies contain no placeholders", () => {
  // Blocks the deployment until the controller's details are filled in.
  for (const file of ["dist/datenschutz.html", "dist/privacy.html"]) {
    expect(readFileSync(file, "utf8"), file).not.toMatch(/\[\[[A-Z_]+\]\]/);
  }
});
