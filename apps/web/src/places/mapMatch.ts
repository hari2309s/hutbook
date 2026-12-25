// Finding places by name in the maps saved on this phone: the plain parts,
// with no map code, so they can be tested on their own. The search itself
// is in mapSearch.ts.

/** Letters that don't come apart into a base letter and an accent, as people type them. */
const LETTERS: Record<string, string> = { ß: "ss", æ: "ae", œ: "oe", ø: "o", ł: "l", đ: "d", ð: "d", þ: "th", ı: "i", ŀ: "l" }

/** Lower case, with accents taken off, so "Tromso" finds "Tromsø" and "lubeck" finds "Lübeck". */
export function fold(s: string): string {
  return s
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[ßæœøłđðþıŀ]/g, (c) => LETTERS[c] ?? c)
    .replace(/\s+/g, " ")
    .trim()
}

/** How well a name matches: 0 the whole name, 1 the start of it, 2 the start of a word in it. */
export type Tier = 0 | 1 | 2

/** The best match of the typed text (already folded) to any of a place's folded names. */
export function matchTier(keys: readonly string[], q: string): Tier | undefined {
  if (q.length < 2) return undefined
  let best: Tier | undefined
  for (const key of keys) {
    if (key === q) return 0
    if (key.startsWith(q)) best = 1
    else if (best === undefined && wordStarts(key, q)) best = 2
  }
  return best
}

/** True if a word after the first starts with the text: "Schloss Neuschwanstein" for "neu". */
function wordStarts(key: string, q: string): boolean {
  for (const m of key.matchAll(/[^\p{L}\p{N}]+/gu)) {
    const at = m.index + m[0].length
    if (at < key.length && key.startsWith(q, at)) return true
  }
  return false
}

const R = 6371

/** Great-circle distance in km. */
export function km(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const rad = Math.PI / 180
  const dLat = (b.lat - a.lat) * rad
  const dLon = (b.lon - a.lon) * rad
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)))
}

/** Places this close with the same name are one place, seen twice. */
export const SAME_PLACE_KM = 0.15

export type Candidate = {
  name: string
  lat: number
  lon: number
  /** The folded names to match: the name, and others the map gives it. */
  keys: readonly string[]
  /** How early the map shows it (its `min_zoom`): lower is better known. */
  rank: number
}

/**
 * The places that match, best first: by how well the name matches, then by
 * distance to `near` when given, otherwise by how well known the place is.
 * The same name within about 150 m is kept once. At most `limit`.
 */
export function bestMatches<T extends Candidate>(candidates: Iterable<T>, text: string, opts: { near?: { lat: number; lon: number }; limit?: number } = {}): T[] {
  const q = fold(text)
  const limit = opts.limit ?? 5
  if (q.length < 2 || limit <= 0) return []
  const near = opts.near
  const hits: { c: T; tier: Tier; d: number }[] = []
  for (const c of candidates) {
    const tier = matchTier(c.keys, q)
    if (tier !== undefined) hits.push({ c, tier, d: near ? km(near, c) : 0 })
  }
  hits.sort((a, b) => a.tier - b.tier || a.d - b.d || a.c.rank - b.c.rank || a.c.name.length - b.c.name.length || a.c.name.localeCompare(b.c.name))
  const out: T[] = []
  const kept: { key: string; c: T }[] = []
  for (const { c } of hits) {
    const key = fold(c.name)
    if (kept.some((k) => k.key === key && km(k.c, c) <= SAME_PLACE_KM)) continue
    kept.push({ key, c })
    out.push(c)
    if (out.length >= limit) break
  }
  return out
}

// ---------------------------------------------------------------- kinds

/**
 * Kinds that are indoors by their nature, as Protomaps names them (the OSM
 * tag's own value: tourism=museum, amenity=cinema, shop=mall and so on). A
 * castle, a church or a station may be mostly outdoors, so they aren't here.
 */
const INDOOR = new Set(["museum", "gallery", "art_gallery", "cinema", "theatre", "theater", "library", "aquarium", "planetarium", "mall", "shopping_centre", "shopping_center"])

/** True only for kinds that are reliably indoors. */
export function indoorKind(kind: string): boolean {
  return INDOOR.has(kind.toLowerCase())
}

/** Plain words for the map's kinds. Anything else is its own name, tidied. */
const WORDS: Record<string, string> = {
  // Places
  city: "City",
  town: "Town",
  village: "Village",
  hamlet: "Hamlet",
  suburb: "Suburb",
  quarter: "Quarter",
  neighbourhood: "Neighbourhood",
  macrohood: "District",
  locality: "Place",
  isolated_dwelling: "House",
  farm: "Farm",
  country: "Country",
  region: "Region",
  state: "Region",
  province: "Region",
  // Getting about
  station: "Train stop",
  halt: "Train stop",
  bus_stop: "Bus stop",
  ferry_terminal: "Ferry",
  aerodrome: "Airport",
  airfield: "Airfield",
  parking: "Parking",
  fuel: "Fuel",
  charging_station: "Charging",
  bicycle_rental: "Bike hire",
  car_rental: "Car hire",
  // Outdoors
  peak: "Peak",
  viewpoint: "Viewpoint",
  beach: "Beach",
  alpine_hut: "Mountain hut",
  wilderness_hut: "Hut",
  shelter: "Shelter",
  camp_site: "Campsite",
  picnic_site: "Picnic spot",
  drinking_water: "Drinking water",
  water_point: "Water",
  national_park: "National park",
  nature_reserve: "Nature reserve",
  park: "Park",
  garden: "Garden",
  forest: "Forest",
  swimming_area: "Swimming",
  marina: "Marina",
  // Sights
  castle: "Castle",
  museum: "Museum",
  gallery: "Gallery",
  art_gallery: "Gallery",
  aquarium: "Aquarium",
  planetarium: "Planetarium",
  zoo: "Zoo",
  attraction: "Sight",
  landmark: "Landmark",
  memorial: "Memorial",
  monument: "Monument",
  ruins: "Ruins",
  archaeological_site: "Old remains",
  artwork: "Artwork",
  theme_park: "Theme park",
  // Indoors and in town
  cinema: "Cinema",
  theatre: "Theatre",
  theater: "Theatre",
  library: "Library",
  mall: "Shopping centre",
  shopping_centre: "Shopping centre",
  townhall: "Town hall",
  post_office: "Post office",
  information: "Information",
  toilets: "Toilets",
  hospital: "Hospital",
  clinic: "Clinic",
  pharmacy: "Pharmacy",
  supermarket: "Supermarket",
  convenience: "Shop",
  bakery: "Bakery",
  cafe: "Café",
  restaurant: "Restaurant",
  pub: "Pub",
  bar: "Bar",
  hotel: "Hotel",
  hostel: "Hostel",
  guest_house: "Guest house",
  bed_and_breakfast: "B&B",
  chalet: "Chalet",
  place_of_worship: "Place of worship",
  university: "University",
  college: "College",
  school: "School",
  stadium: "Stadium",
  cemetery: "Cemetery",
  other: "Place",
}

/** Plain words for a kind: "Train stop" for station, "Castle", "Village"; others tidied ("ski_resort" → "Ski resort"). */
export function kindWords(kind: string): string {
  const k = kind.trim().toLowerCase()
  const known = WORDS[k]
  if (known) return known
  const plain = k.replace(/[_:]+/g, " ").replace(/\s+/g, " ").trim()
  return plain ? plain[0]!.toUpperCase() + plain.slice(1) : "Place"
}
