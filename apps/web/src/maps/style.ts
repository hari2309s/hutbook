import type { StyleSpecification, VectorSourceSpecification } from "maplibre-gl"
import { useTheme } from "../platform/theme.js"
import { useStretch } from "../platform/stretch.js"

// The map's look, exactly as the designs draw it (L19, D38), and never blue,
// orange or yellow (D20). Each colour below names the design it comes from.
// A few map lines use colours the designs draw but their README table leaves
// out (#CDA997, #B98F7B, #7D5C4C, #A98370, #B8ABA0, #8E7466). Where no design
// draws a feature, it takes the nearest colour from the README table.
// Water must never be mistaken for anything else: lakes and sea have a pale
// fill with a darker edge, rivers their own line and italic labels.
// Every line is drawn exactly as the data has it: no smoothing.

const LIGHT = {
  /** Land: README table, designs 12 and 38. */
  land: "#EED9CD",
  /** Routes and lines people drew: text colour, design 12. */
  route: "#24282D",
  /** Stops and places on the trip: page-coloured, with an ink ring, design 12. */
  clay: "#FCFAF7",
  /** The ring round a stop. */
  ink: "#24282D",
  /** Labels and your position: text colour, designs 12 and 38. */
  text: "#24282D",
  /** Road names: no design draws them, so the README's quieter text. */
  muted: "#464E57",
  /** Minor roads: no design draws them, so the main road colour of design 26. */
  line: "#B8ABA0",
  /** Country and region borders, dashed: design 12. */
  border: "#B98F7B",
  /** Buildings: no design draws them, so the README's thin dividers. */
  soft: "#D8C8BB",
  /** Parks and woods: no design draws them, so the README's highlighted area. */
  bone: "#E8D2C6",
  /** Sea and lakes: README table, design 12. */
  water: "#DCBBA9",
  /** The coast and lake edges: design 12. */
  waterEdge: "#CDA997",
  /** Rivers: design 12. */
  river: "#CDA997",
  /** The outline round labels: the land colour, designs 12 and 38. */
  halo: "#EED9CD",
  /** Main roads: design 26. */
  road: "#B8ABA0",
  /** Railways: design 13. */
  rail: "#B98F7B",
  /** Footpaths: no design draws them, so the README's top fade (start). */
  path: "#C79F8B",
}

/** Dark theme maps (D22, D31): deep clay land, with cream routes and stops. */
const DARK: typeof LIGHT = {
  land: "#5A4034",
  route: "#F7F2EC",
  clay: "#261B16",
  ink: "#F7F2EC",
  text: "#F7F2EC",
  muted: "#D8C8BB",
  /** Design 26 draws roads in the same colour in both themes. */
  line: "#B8ABA0",
  border: "#A98370",
  soft: "#5A4337",
  bone: "#573D31",
  water: "#2B1D16",
  waterEdge: "#7D5C4C",
  river: "#7D5C4C",
  halo: "#5A4034",
  road: "#B8ABA0",
  rail: "#A98370",
  path: "#8A604C",
}

/**
 * True black, for stretch mode in the dark theme (D31), drawn as design 38
 * in dark. Water edges and rivers take its lake edge. What design 38
 * doesn't draw keeps the dark map's colour. The trail screens keep the
 * dark map since D43.
 */
const TRAIL: typeof LIGHT = {
  ...DARK,
  land: "#000000",
  clay: "#000000",
  water: "#2E2B28",
  waterEdge: "#8E7466",
  river: "#8E7466",
  halo: "#000000",
}

export type MapTheme = "light" | "dark" | "trail"

/** The map's theme now, as the page's colours have it (styles.css). */
function mapTheme(): MapTheme {
  const d = document.documentElement.dataset
  if (d.theme !== "dark") return "light"
  return d.stretch === "on" ? "trail" : "dark"
}

/** The map's theme, for remaking a map when it changes. Stretch mode turns the map true black. */
export function useMapTheme(): MapTheme {
  const theme = useTheme()
  const stretch = useStretch()
  if (theme !== "dark") return "light"
  return stretch ? "trail" : "dark"
}

/** The map colours for the theme showing now. Read when a map is made. */
export function mapColours(): typeof LIGHT {
  const t = mapTheme()
  return t === "trail" ? TRAIL : t === "dark" ? DARK : LIGHT
}

const FONT = ["Noto Sans Regular"]
const FONT_ITALIC = ["Noto Sans Italic"]
const FONT_BOLD = ["Noto Sans Medium"]

export function mapStyle(source: VectorSourceSpecification): StyleSpecification {
  const C = mapColours()
  return {
    version: 8,
    glyphs: "/fonts/{fontstack}/{range}.pbf",
    sources: {
      area: { ...source, attribution: "© OpenStreetMap contributors" },
    },
    layers: [
      { id: "background", type: "background", paint: { "background-color": C.land } },
      { id: "earth", type: "fill", source: "area", "source-layer": "earth", paint: { "fill-color": C.land } },
      {
        id: "landcover",
        type: "fill",
        source: "area",
        "source-layer": "landcover",
        filter: ["in", ["get", "kind"], ["literal", ["forest", "wood", "grassland", "scrub"]]],
        paint: { "fill-color": C.bone, "fill-opacity": 0.6 },
      },
      {
        id: "landuse",
        type: "fill",
        source: "area",
        "source-layer": "landuse",
        filter: ["in", ["get", "kind"], ["literal", ["park", "forest", "wood", "nature_reserve", "national_park", "protected_area"]]],
        paint: { "fill-color": C.bone },
      },
      {
        id: "water",
        type: "fill",
        source: "area",
        "source-layer": "water",
        filter: ["==", ["geometry-type"], "Polygon"],
        paint: { "fill-color": C.water, "fill-outline-color": C.waterEdge },
      },
      {
        id: "rivers",
        type: "line",
        source: "area",
        "source-layer": "water",
        filter: ["==", ["geometry-type"], "LineString"],
        paint: {
          "line-color": C.river,
          "line-width": ["interpolate", ["linear"], ["zoom"], 8, 0.6, 14, ["match", ["get", "kind"], "river", 3, 1.4]],
        },
      },
      {
        id: "boundaries",
        type: "line",
        source: "area",
        "source-layer": "boundaries",
        paint: { "line-color": C.border, "line-width": 1, "line-dasharray": [5, 3] },
      },
      {
        id: "roads-minor",
        type: "line",
        source: "area",
        "source-layer": "roads",
        filter: ["in", ["get", "kind"], ["literal", ["minor_road", "other"]]],
        paint: { "line-color": C.line, "line-width": ["interpolate", ["linear"], ["zoom"], 12, 0.8, 16, 4] },
      },
      {
        id: "paths",
        type: "line",
        source: "area",
        "source-layer": "roads",
        filter: ["==", ["get", "kind"], "path"],
        minzoom: 12,
        paint: { "line-color": C.path, "line-width": 1.2, "line-dasharray": [2, 1.5] },
      },
      {
        id: "roads-major",
        type: "line",
        source: "area",
        "source-layer": "roads",
        filter: ["in", ["get", "kind"], ["literal", ["highway", "major_road"]]],
        paint: { "line-color": C.road, "line-width": ["interpolate", ["linear"], ["zoom"], 6, 0.8, 14, 2.4, 18, 8] },
      },
      {
        id: "rail",
        type: "line",
        source: "area",
        "source-layer": "roads",
        filter: ["==", ["get", "kind"], "rail"],
        paint: { "line-color": C.rail, "line-width": 1, "line-dasharray": [4, 2] },
      },
      {
        id: "buildings",
        type: "fill",
        source: "area",
        "source-layer": "buildings",
        minzoom: 14,
        paint: { "fill-color": C.soft },
      },
      {
        id: "river-labels",
        type: "symbol",
        source: "area",
        "source-layer": "water",
        filter: ["all", ["has", "name"], ["==", ["geometry-type"], "LineString"]],
        layout: { "text-field": ["get", "name"], "text-font": FONT_ITALIC, "text-size": 14, "symbol-placement": "line" },
        paint: { "text-color": C.text, "text-halo-color": C.halo, "text-halo-width": 1.5 },
      },
      {
        id: "lake-labels",
        type: "symbol",
        source: "area",
        "source-layer": "water",
        filter: ["all", ["has", "name"], ["!=", ["geometry-type"], "LineString"]],
        layout: { "text-field": ["get", "name"], "text-font": FONT_ITALIC, "text-size": 14 },
        paint: { "text-color": C.text, "text-halo-color": C.halo, "text-halo-width": 1.5 },
      },
      {
        id: "road-labels",
        type: "symbol",
        source: "area",
        "source-layer": "roads",
        minzoom: 13,
        filter: ["has", "name"],
        layout: { "text-field": ["get", "name"], "text-font": FONT, "text-size": 14, "symbol-placement": "line" },
        paint: { "text-color": C.muted, "text-halo-color": C.halo, "text-halo-width": 1.5 },
      },
      {
        id: "places",
        type: "symbol",
        source: "area",
        "source-layer": "places",
        filter: ["has", "name"],
        layout: {
          "text-field": ["get", "name"],
          "text-font": FONT_BOLD,
          "text-size": ["match", ["get", "kind"], "locality", 14, "region", 14, 15],
        },
        paint: { "text-color": C.text, "text-halo-color": C.halo, "text-halo-width": 2 },
      },
    ],
  }
}

