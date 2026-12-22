import { defineConfig } from "vite"
import react from "@vitejs/plugin-react"
import wasm from "vite-plugin-wasm"

// WASM settings follow the @automerge/automerge-repo-subduction README.
// The service worker (vite-plugin-pwa) is added with the offline-start step.
export default defineConfig({
  plugins: [react(), wasm()],
  build: { target: "esnext" },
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
