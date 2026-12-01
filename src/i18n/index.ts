import { de, type Dictionary, type MessageKey } from "./de";
import { en } from "./en";

export type Locale = "de" | "en";
export type { MessageKey };

export const DICTIONARIES: Record<Locale, Dictionary> = { de, en };
export const STORAGE_KEY = "sm-mural.locale";

/** Picks the start locale: stored choice, else browser languages, else English. */
export function detectLocale(stored: string | null, languages: readonly string[]): Locale {
  if (stored === "de" || stored === "en") return stored;
  return languages.some((l) => l.toLowerCase().startsWith("de")) ? "de" : "en";
}

/** Looks up a message and fills `{name}` placeholders. */
export function translate(
  locale: Locale,
  key: MessageKey,
  params: Record<string, string | number> = {},
): string {
  const template = DICTIONARIES[locale][key];
  return template.replace(/\{(\w+)\}/g, (m, name: string) =>
    name in params ? String(params[name]) : m,
  );
}
