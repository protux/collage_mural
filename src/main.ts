import "./styles.css";
import { detectLocale, STORAGE_KEY } from "./i18n";
import { startApp } from "./ui/app";

function storedLocale(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

startApp(detectLocale(storedLocale(), navigator.languages ?? [navigator.language]));
