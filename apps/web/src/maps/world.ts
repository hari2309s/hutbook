// The Natural Earth 1:50m world map, bundled with the app. Loaded once and
// shared by the world map screens and by saved maps, which draw it past the
// edge of what was saved.

export type GeoJSON = { type: "FeatureCollection"; features: unknown[] }
export type World = { source: string; layers: Record<"land" | "borders" | "lakes" | "rivers", GeoJSON> }

let world: Promise<World> | undefined
export function loadWorld(): Promise<World> {
  world ??= fetch("/overview/world.json").then((r) => {
    if (!r.ok) throw new Error("No world map")
    return r.json() as Promise<World>
  })
  world.catch(() => (world = undefined))
  return world
}
