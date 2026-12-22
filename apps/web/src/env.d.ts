/// <reference types="vite-plugin-pwa/react" />

/** Which build is running: git commit and build time. Set in vite.config.ts. */
declare const __APP_BUILD__: string
/** False in production: drafts that need expert review stay out. */
declare const __SHOW_DRAFTS__: boolean
