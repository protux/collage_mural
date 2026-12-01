import { defineConfig } from "vitest/config";

// base "./" so the app works under any GitHub Pages sub-path (ADR 0009).
export default defineConfig({
  base: "./",
  build: { target: "es2022" },
  test: {
    include: ["src/**/*.test.ts"],
    coverage: { include: ["src/core/**", "src/render/**", "src/i18n/**"] },
  },
});
