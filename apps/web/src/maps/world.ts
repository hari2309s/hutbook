// The Natural Earth 1:50m world map, bundled with the app: one file per
// layer, made by scripts/overview.py. Maps load them by address, so
// MapLibre's worker reads them off the main thread, and the app keeps them
// for airplane mode (vite.config.ts). Shared by the world map screens and by
// saved maps, which draw it past the edge of what was saved.

export type GeoJSON = { type: "FeatureCollection"; features: unknown[] }
export type WorldLayer = "land" | "borders" | "lakes" | "rivers"

/** Where a layer of the world map is kept. */
export function worldUrl(layer: WorldLayer): string {
  return `/overview/${layer}.json`
}
