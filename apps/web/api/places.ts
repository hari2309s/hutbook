// Place suggestions while online (decision D9). The phone asks us, we ask
// Photon (OpenStreetMap data, komoot's public server), so Photon never sees
// the phone's address. Stateless: nothing is stored, and the search text is
// never logged.

export const config = { runtime: "edge" }

const LANGS = new Set(["en", "de", "fr", "it"])

type PhotonFeature = {
  geometry?: { coordinates?: [number, number] }
  properties?: Record<string, string | undefined>
}

export type OnlinePlace = { name: string; detail: string; lat: number; lon: number; source: string }

export default async function handler(req: Request): Promise<Response> {
  const url = new URL(req.url)
  const q = (url.searchParams.get("q") ?? "").trim().slice(0, 100)
  if (q.length < 2) return json({ places: [] }, 200)
  const lang = url.searchParams.get("lang") ?? "en"

  const upstream = new URL("https://photon.komoot.io/api/")
  upstream.searchParams.set("q", q)
  upstream.searchParams.set("limit", "6")
  upstream.searchParams.set("lang", LANGS.has(lang) ? lang : "en")

  try {
    const r = await fetch(upstream, {
      headers: { "User-Agent": "Hutbook place search" },
      signal: AbortSignal.timeout(4000),
    })
    if (!r.ok) return json({ places: [] }, 502)
    const data = (await r.json()) as { features?: PhotonFeature[] }
    const places: OnlinePlace[] = []
    for (const f of data.features ?? []) {
      const c = f.geometry?.coordinates
      const p = f.properties ?? {}
      if (!c || typeof c[0] !== "number" || typeof c[1] !== "number" || !p.name) continue
      const street = [p.street, p.housenumber].filter(Boolean).join(" ")
      const detail = [street, p.city !== p.name ? p.city : "", p.state, p.country].filter(Boolean).join(", ")
      // Coordinates exactly as given: never rounded or moved.
      places.push({ name: p.name, detail, lat: c[1], lon: c[0], source: "OpenStreetMap" })
    }
    // Places rarely change: let the phone and Vercel's edge reuse answers for a day.
    return json({ places }, 200, "public, max-age=86400")
  } catch {
    return json({ places: [] }, 502)
  }
}

function json(body: unknown, status: number, cache = "no-store"): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": cache },
  })
}
