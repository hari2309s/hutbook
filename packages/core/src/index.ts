// Shared list model, trip-file format and the Storage, Transport and Identity
// interfaces. Pure TypeScript: no browser APIs, no React, so it runs in Node tests.

/** The product name is not a registered trademark yet. Use this everywhere. */
export const APP_NAME = "Hutbook"

/** Shown under the name on first open, in the manifest and the README. */
export const TAGLINE = "From hut to hut, page by page."

export * from "./interfaces.js"
export * from "./list.js"
export * from "./tripFile.js"
