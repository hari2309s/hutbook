import { execSync } from "node:child_process"
import { defineConfig } from "vite"
import react from "@vitejs/plugin-react"
import tailwindcss from "@tailwindcss/vite"
import { VitePWA } from "vite-plugin-pwa"
import wasm from "vite-plugin-wasm"
import { APP_NAME, BAND, TAGLINE } from "../../packages/core/src/brand.ts"

// Which build this is, shown on the test page so two phones can confirm they
// run the same app. The git commit when available, plus the build time.
function gitCommit(): string {
  try {
    return execSync("git rev-parse --short HEAD", { stdio: ["ignore", "pipe", "ignore"] }).toString().trim()
  } catch {
    return "dev" // Not a git checkout.
  }
}

function buildStamp(): string {
  // Vercel builds without git history but names the commit in its environment.
  const commit = process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? gitCommit()
  return `${commit} ${new Date().toISOString().slice(0, 16).replace("T", " ")}Z`
}

// WASM settings follow the @automerge/automerge-repo-subduction README.
export default defineConfig({
  define: {
    __APP_BUILD__: JSON.stringify(buildStamp()),
    // Unreviewed safety pages (the emergency draft) are built only when asked
    // for, with HUTBOOK_DRAFTS=1 on a developer's own machine. Never set it for
    // a deploy: previews and self-hosted builds are seen by real people too.
    __SHOW_DRAFTS__: JSON.stringify(process.env.HUTBOOK_DRAFTS === "1"),
    // Test device slots (`?device=b`) never ship to production.
    __DEVICE_SLOTS__: JSON.stringify(process.env.VERCEL_ENV !== "production"),
  },
  plugins: [
    react(),
    // Tailwind, brought in gradually (D39, docs/plans/tailwind.md).
    tailwindcss(),
    wasm(),
    // The display name lives in one constant: index.html gets it from there too.
    { name: "app-name", transformIndexHtml: (html: string) => html.replaceAll("__APP_NAME__", APP_NAME) },
    VitePWA({
      // A new version waits until the person taps Reload: never swap the app
      // under someone mid-edit. Updates are checked on open, never polled.
      registerType: "prompt",
      injectRegister: false,
      includeAssets: ["icons/favicon.svg", "icons/favicon-32.png", "icons/apple-touch-icon.png"],
      manifest: {
        name: APP_NAME,
        short_name: APP_NAME,
        description: TAGLINE,
        lang: "en",
        start_url: "/",
        scope: "/",
        display: "standalone",
        orientation: "portrait",
        background_color: "#FCFAF7",
        theme_color: BAND,
        icons: [
          // The picture on its own, and a padded copy on clay for phones
          // that cut icons into circles or rounded squares.
          { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
          { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
          { src: "/icons/maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
          { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        // Everything the app needs to open in airplane mode: about 15.8 MB in
        // all (measured 24 December 2026). Both WASM files 7.2 MB, scripts
        // 2.9 MB, the world map 2.3 MB in one file per layer (true
        // coastlines, never simplified), map label glyphs 2.1 MB (Latin, Greek and Cyrillic in the three
        // Noto fonts the map styles use, D13), the town list 1.2 MB (D9),
        // and fonts and icons.
        // Fonts as .woff2 only: every browser the app runs on reads it, and
        // the .woff copies the font CSS also lists are only fetched by ones
        // that don't.
        globPatterns: ["**/*.{html,js,css,wasm,woff2,svg,png,webmanifest,txt,pbf}", "overview/*.json"],
        // The landing page (/welcome) is a web page about the app, not part of
        // it: it isn't stored for airplane mode.
        globIgnores: ["welcome/**"],
        maximumFileSizeToCacheInBytes: 10 * 1024 * 1024,
        navigateFallback: "/index.html",
        // Place search (D9) is a server answer, never the app page, and so is
        // the account server (D21): its sign-in pages must reach Google. The
        // landing page is its own page, never the app.
        navigateFallbackDenylist: [/^\/api\//, /^\/maps\//, /^\/sb\//, /^\/heights\//, /^\/welcome(\/|$)/],
        cleanupOutdatedCaches: true,
        // No runtime caching: the only other request is place search, which is live only.
        runtimeCaching: [],
      },
    }),
  ],
  build: { target: "esnext" },
  // Locally, do what the Vercel rewrites in vercel.json do (decision D14).
  server: { proxy: tileProxy() },
  preview: { proxy: tileProxy() },
  worker: {
    format: "es",
    plugins: () => [wasm()],
  },
  optimizeDeps: {
    // Pre-bundling breaks the .wasm asset URLs. Keep automerge-repo itself
    // pre-bundled so its CommonJS eventemitter3 dependency works in dev.
    exclude: ["@automerge/automerge", "@automerge/subduction"],
  },
})

function tileProxy() {
  // The account server (D21), when SUPABASE_URL is set for local testing.
  const sb = process.env.SUPABASE_URL
  return {
    ...(sb ? { "/sb": { target: sb, changeOrigin: true, rewrite: (p: string) => p.replace(/^\/sb/, "") } } : {}),
    "/tiles/builds.json": { target: "https://build-metadata.protomaps.dev", changeOrigin: true, rewrite: () => "/builds.json" },
    "/tiles/basemap": { target: "https://build.protomaps.com", changeOrigin: true, rewrite: (p: string) => p.replace(/^\/tiles\/basemap/, "") },
    // Heights for the climb profile (design 35), from Terrain Tiles on AWS.
    "/heights": { target: "https://s3.amazonaws.com", changeOrigin: true, rewrite: (p: string) => p.replace(/^\/heights/, "/elevation-tiles-prod/terrarium") },
  }
}
