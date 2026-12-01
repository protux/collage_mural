import { describe, expect, it } from "vitest";
import { de } from "./de";
import { en } from "./en";
import { detectLocale, translate } from "./index";

describe("dictionaries", () => {
  it("have identical keys", () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(de).sort());
  });

  it("have no empty texts and matching placeholders", () => {
    const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
    for (const key of Object.keys(de) as (keyof typeof de)[]) {
      expect(de[key].trim(), key).not.toBe("");
      expect(en[key].trim(), key).not.toBe("");
      expect(placeholders(en[key]), key).toEqual(placeholders(de[key]));
    }
  });
});

describe("detectLocale", () => {
  it("prefers the stored choice", () => {
    expect(detectLocale("en", ["de-DE"])).toBe("en");
    expect(detectLocale("de", ["en-US"])).toBe("de");
  });

  it("falls back to browser languages, then English", () => {
    expect(detectLocale(null, ["fr", "de-AT"])).toBe("de");
    expect(detectLocale("xx", ["fr"])).toBe("en");
    expect(detectLocale(null, [])).toBe("en");
  });
});

describe("translate", () => {
  it("fills placeholders and keeps unknown ones", () => {
    expect(translate("de", "images.count", { n: 5 })).toBe("5 Fotos");
    expect(translate("en", "images.remove", {})).toBe("Remove photo {n}");
  });
});
