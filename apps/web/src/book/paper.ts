// The book's colours (D52). The book is paper: it is always the light theme
// from the designs' README (D31), whatever the app is showing, so these are
// the light theme's named values, kept in this one place.

export const PAPER = {
  page: "#FCFAF7",
  ink: "#24282D",
  quiet: "#464E57",
  headSerif: "#7C4B34",
  figure: "#96634A",
  highlight: "#E8D2C6",
  border: "#6B7179",
  divider: "#D8C8BB",
  fadeTop: "#C79F8B",
  fadeMid: "#E3C8BA",
  land: "#EED9CD",
  water: "#DCBBA9",
  /** The coast's thin edge, and the darker contour lines. */
  landEdge: "#CDA997",
  /** Country borders, dashed. */
  borderLine: "#B98F7B",
  /** The lighter contour lines. */
  contour: "#DDC0B0",
  /** Behind the app's preview of the book: the highlighted areas' colour. */
  desk: "#E8D2C6",
} as const
