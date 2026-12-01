import { defineConfig, type Plugin } from "vitest/config";

/**
 * Content Security Policy for the production build (ADR 0014). Not used by the dev
 * server, which injects inline styles for hot reloading.
 */
export const CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' blob: data:",
  "connect-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "object-src 'none'",
].join("; ");

function cspPlugin(): Plugin {
  return {
    name: "csp-meta",
    apply: "build",
    transformIndexHtml: () => [
      {
        tag: "meta",
        attrs: { "http-equiv": "Content-Security-Policy", content: CSP },
        injectTo: "head-prepend",
      },
    ],
  };
}

// base "./" so the app works under any GitHub Pages sub-path (ADR 0009).
export default defineConfig({
  base: "./",
  plugins: [cspPlugin()],
  build: {
    target: "es2022",
    rollupOptions: {
      // the app plus the static privacy policy pages (German is authoritative)
      input: { main: "index.html", datenschutz: "datenschutz.html", privacy: "privacy.html" },
    },
  },
  test: {
    include: ["src/**/*.test.ts"],
    // All layers are reported. src/ui is mainly covered by the Playwright tests,
    // which this number does not include (ADR 0012).
    coverage: { include: ["src/**/*.ts"], exclude: ["src/**/*.test.ts", "src/main.ts"] },
  },
});
