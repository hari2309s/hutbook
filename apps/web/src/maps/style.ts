import type { StyleSpecification, VectorSourceSpecification } from "maplibre-gl"

// The map's look, in the app's colours only (no blue, orange or yellow), D20.
// Water must never be mistaken for anything else: lakes and sea have a pale
// fill with a darker edge, rivers their own grey line and italic labels.
// Every line is drawn exactly as the data has it: no smoothing.

const LIGHT = {
  land: "#F7F2EC",
  /** Routes and lines people drew. */
  route: "#464E57",
  /** Stops and places on the trip, with an ink ring. */
  clay: "#B88E78",
  /** The ring round a stop. */
  ink: "#24282D",
  /** Labels and your position. */
  text: "#24282D",
  muted: "#464E57",
  line: "#AFA69C",
  border: "#8E857C",
  soft: "#D8C8BB",
  bone: "#E6DDD3",
  water: "#C4C1BC",
  waterEdge: "#AFA69C",
  halo: "#F7F2EC",
}

/** Dark theme maps (D22): deep clay, with cream routes and stops. */
const DARK: typeof LIGHT = {
  land: "#6E4F42",
  route: "#F7F2EC",
  clay: "#F7F2EC",
  ink: "#1C140F",
  text: "#F7F2EC",
  muted: "#D8C8BB",
  line: "#8F6D5D",
  border: "#AB8874",
  soft: "#4C3A30",
  bone: "#5F4A3E",
  water: "#2B1D16",
  waterEdge: "#8F6D5D",
  halo: "#2B1D16",
}

/** The map colours for the theme showing now. Read when a map is made. */
export function mapColours(): typeof LIGHT {
  return document.documentElement.dataset.theme === "dark" ? DARK : LIGHT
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
          "line-color": C.waterEdge,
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
        paint: { "line-color": C.muted, "line-width": 1.2, "line-dasharray": [2, 1.5] },
      },
      {
        id: "roads-major",
        type: "line",
        source: "area",
        "source-layer": "roads",
        filter: ["in", ["get", "kind"], ["literal", ["highway", "major_road"]]],
        paint: { "line-color": C.muted, "line-width": ["interpolate", ["linear"], ["zoom"], 6, 0.6, 14, 3, 18, 10] },
      },
      {
        id: "rail",
        type: "line",
        source: "area",
        "source-layer": "roads",
        filter: ["==", ["get", "kind"], "rail"],
        paint: { "line-color": C.ink, "line-width": 1, "line-dasharray": [4, 2] },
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
        layout: { "text-field": ["get", "name"], "text-font": FONT_ITALIC, "text-size": 13, "symbol-placement": "line" },
        paint: { "text-color": C.muted, "text-halo-color": C.halo, "text-halo-width": 1.5 },
      },
      {
        id: "lake-labels",
        type: "symbol",
        source: "area",
        "source-layer": "water",
        filter: ["all", ["has", "name"], ["!=", ["geometry-type"], "LineString"]],
        layout: { "text-field": ["get", "name"], "text-font": FONT_ITALIC, "text-size": 13 },
        paint: { "text-color": C.muted, "text-halo-color": C.halo, "text-halo-width": 1.5 },
      },
      {
        id: "road-labels",
        type: "symbol",
        source: "area",
        "source-layer": "roads",
        minzoom: 13,
        filter: ["has", "name"],
        layout: { "text-field": ["get", "name"], "text-font": FONT, "text-size": 12, "symbol-placement": "line" },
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
          "text-size": ["match", ["get", "kind"], "locality", 14, "region", 13, 15],
        },
        paint: { "text-color": C.text, "text-halo-color": C.halo, "text-halo-width": 2 },
      },
    ],
  }
}

