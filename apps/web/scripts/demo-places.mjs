// Makes src/demo/places.json: the real places in the demo's trips (D46),
// looked up once in OpenStreetMap through Photon, the same search the app's
// own /api/places uses, so each position is exactly as OpenStreetMap has it.
// Run with: node scripts/demo-places.mjs
//
// Run by hand while building the demo, never by the app. Check what it
// prints: the first answer is taken, and `near` keeps it in the right town.
// On 25 December 2026 Photon stopped answering partway, so three entries
// came from OpenStreetMap's Nominatim instead: BER (way 859790021), Karnak
// (relation 14358790) and the Valley of the Kings (way 115773400).

import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const OUT = join(dirname(fileURLToPath(import.meta.url)), "..", "src", "demo", "places.json")

/** id: [what to search for, the name shown, near lat, near lon, OpenStreetMap kind wanted]. */
const PLACES = {
  // Amsterdam, the tulips and the windmills, last month
  berlinHbf: ["Berlin Hauptbahnhof", "Berlin Hauptbahnhof", 52.52, 13.37],
  amsterdamCentraal: ["Amsterdam Centraal", "Amsterdam Centraal", 52.379, 4.9, "railway:station"],
  amsterdam: ["Amsterdam", "Amsterdam", 52.37, 4.89, "place:city"],
  jordaan: ["Jordaan", "Jordaan, Amsterdam", 52.375, 4.88, "place"],
  foodhallen: ["Foodhallen", "Foodhallen", 52.367, 4.868],
  vondelpark: ["Vondelpark", "Vondelpark", 52.358, 4.868, "leisure:park"],
  keukenhof: ["Keukenhof", "Keukenhof", 52.27, 4.546, "leisure:garden"],
  lisse: ["Lisse", "Lisse", 52.258, 4.557, "place"],
  zaanseSchans: ["Zaanse Schans", "Zaanse Schans", 52.474, 4.818],
  zaandijk: ["Zaandijk Zaanse Schans", "Zaandijk Zaanse Schans station", 52.471, 4.807, "railway:station"],
  // The Alps, last summer, archived
  innsbruck: ["Innsbruck", "Innsbruck", 47.26, 11.39, "place:city"],
  neustift: ["Neustift im Stubaital", "Neustift im Stubaital", 47.11, 11.31, "place"],
  // Zell am See, now
  munichHbf: ["München Hauptbahnhof", "München Hauptbahnhof", 48.14, 11.56],
  zellStation: ["Zell am See", "Zell am See station", 47.32, 12.8, "railway:station"],
  zell: ["Zell am See", "Zell am See", 47.32, 12.8],
  schmittenBahn: ["Schmittenhöhebahn", "Schmittenhöhebahn", 47.33, 12.78],
  schmittenhoehe: ["Schmittenhöhe", "Schmittenhöhe", 47.33, 12.74],
  saalbach: ["Saalbach", "Saalbach", 47.39, 12.64],
  prielau: ["Schloss Prielau", "Schloss Prielau", 47.34, 12.81],
  // Egypt, coming up
  ber: ["Flughafen Berlin Brandenburg", "Berlin Brandenburg Airport", 52.36, 13.5, "aeroway:aerodrome"],
  cairoAirport: ["Cairo International Airport", "Cairo International Airport", 30.11, 31.41],
  zamalek: ["Zamalek", "Zamalek, Cairo", 30.06, 31.22],
  pyramids: ["Pyramid of Khufu", "Great Pyramid of Giza", 29.98, 31.13],
  museum: ["Grand Egyptian Museum", "Grand Egyptian Museum", 29.99, 31.12],
  khan: ["Khan el-Khalili", "Khan el-Khalili", 30.05, 31.26],
  ramses: ["Ramses Station", "Ramses Station, Cairo", 30.06, 31.25],
  aswan: ["Aswan", "Aswan", 24.09, 32.9],
  philae: ["Philae Temple", "Philae Temple", 24.03, 32.88],
  luxor: ["Luxor", "Luxor", 25.69, 32.64],
  karnak: ["Karnak", "Karnak Temple", 25.72, 32.66, "historic"],
  valleyKings: ["Valley of the Kings", "Valley of the Kings", 25.74, 32.6, "historic"],
  luxorAirport: ["Luxor International Airport", "Luxor Airport", 25.67, 32.71],
}

// Places already in the file are kept, so a run that Photon cut short can
// carry on. Delete an entry from the file to look it up again.
const out = existsSync(OUT) ? JSON.parse(readFileSync(OUT, "utf8")) : {}
/** Photon is sometimes busy: a few tries, waiting longer each time. */
async function ask(url) {
  for (let n = 0; n < 5; n++) {
    const r = await fetch(url, { headers: { "User-Agent": "hutbook-demo-data/1.0" } }).catch((e) => ({ ok: false, status: e.cause?.code ?? e.message }))
    if (r.ok) return r
    console.warn(`  ${r.status}, trying again`)
    await new Promise((done) => setTimeout(done, 5_000 * (n + 1)))
  }
  throw new Error(`${url}: no answer`)
}

for (const [id, [q, name, lat, lon, kind]] of Object.entries(PLACES)) {
  if (out[id]) continue
  const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&lat=${lat}&lon=${lon}&limit=1&lang=en${kind ? `&osm_tag=${encodeURIComponent(kind)}` : ""}`
  const r = await ask(url)
  const f = (await r.json()).features?.[0]
  if (!f) throw new Error(`${q}: nothing found`)
  const [plon, plat] = f.geometry.coordinates
  const p = f.properties
  console.log(`${id.padEnd(15)} ${plat.toFixed(5)}, ${plon.toFixed(5)}  ${p.name} (${p.osm_key}=${p.osm_value}, ${[p.city, p.country].filter(Boolean).join(", ")})`)
  out[id] = { name, lat: plat, lon: plon, source: "OpenStreetMap" }
  writeFileSync(OUT, JSON.stringify(out, null, 1) + "\n")
  await new Promise((done) => setTimeout(done, 1_000))
}
writeFileSync(OUT, JSON.stringify(Object.fromEntries(Object.keys(PLACES).map((id) => [id, out[id]])), null, 1) + "\n")
console.log(`Wrote ${OUT}`)
