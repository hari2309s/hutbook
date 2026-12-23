/// <reference types="vite-plugin-pwa/react" />

/** Which build is running: git commit and build time. Set in vite.config.ts. */
declare const __APP_BUILD__: string
/** False in production: drafts that need expert review stay out. */
declare const __SHOW_DRAFTS__: boolean

interface ImportMetaEnv {
  /** Supabase's public key, for the optional account (D21). Empty: no account parts. */
  readonly VITE_SUPABASE_ANON_KEY?: string
}
