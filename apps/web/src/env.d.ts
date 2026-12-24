/// <reference types="vite-plugin-pwa/react" />

/** Which build is running: git commit and build time. Set in vite.config.ts. */
declare const __APP_BUILD__: string
/** True only in builds made with HUTBOOK_DRAFTS=1: drafts that need expert review stay out of every deploy. */
declare const __SHOW_DRAFTS__: boolean
/** False in production: `?device=` test slots are ignored there (platform/slot.ts). */
declare const __DEVICE_SLOTS__: boolean

interface ImportMetaEnv {
  /** Supabase's public key, for the optional account (D21). Empty: no account parts. */
  readonly VITE_SUPABASE_ANON_KEY?: string
}
