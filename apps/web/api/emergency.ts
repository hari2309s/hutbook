// A country's emergency phone numbers, looked up while a trip is planned with
// internet (decision D16). The phone asks us, we ask Wikidata, so Wikidata
// never sees the phone's address. Stateless: nothing is stored or logged.

export const config = { runtime: "edge" }

export type NumberUse = "police" | "ambulance" | "fire" | "general"
export type EmergencyAnswer = { country: string; numbers: { number: string; use: NumberUse }[]; source: string }

const USES: [RegExp, NumberUse][] = [
  [/police/i, "police"],
  [/medical|ambulance|health/i, "ambulance"],
  [/fire/i, "fire"],
]

export default async function handler(req: Request): Promise<Response> {
  const country = (new URL(req.url).searchParams.get("country") ?? "").toUpperCase()
  if (!/^[A-Z]{2}$/.test(country)) return json({ error: "country" }, 400)

  // Each "emergency phone number" (P2852) of the country with this ISO code
  // (P297), with what it is for (P366) when Wikidata says.
  const query = `SELECT ?numLabel ?useLabel WHERE {
    ?c wdt:P297 "${country}"; p:P2852 ?st.
    ?st ps:P2852 ?num.
    FILTER NOT EXISTS { ?st wikibase:rank wikibase:DeprecatedRank }
    OPTIONAL { ?st pq:P366 ?use. }
    SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
  }`
  const upstream = new URL("https://query.wikidata.org/sparql")
  upstream.searchParams.set("query", query)

  try {
    const r = await fetch(upstream, {
      headers: { Accept: "application/sparql-results+json", "User-Agent": "Hutbook emergency numbers" },
      signal: AbortSignal.timeout(8000),
    })
    if (!r.ok) return json({ error: "upstream" }, 502)
    const data = (await r.json()) as { results?: { bindings?: Record<string, { value: string } | undefined>[] } }
    const seen = new Set<string>()
    const numbers: EmergencyAnswer["numbers"] = []
    for (const b of data.results?.bindings ?? []) {
      // Keep only what can be dialled: digits, spaces and a leading plus.
      const number = b.numLabel?.value.trim() ?? ""
      if (!/^\+?[0-9][0-9 ]{1,15}$/.test(number)) continue
      const label = b.useLabel?.value ?? ""
      const use = USES.find(([re]) => re.test(label))?.[1] ?? "general"
      if (seen.has(`${number}|${use}`)) continue
      seen.add(`${number}|${use}`)
      numbers.push({ number, use })
    }
    const body: EmergencyAnswer = { country, numbers, source: "Wikidata" }
    // Numbers rarely change: let Vercel's edge reuse an answer for a day.
    return json(body, 200, "public, max-age=86400")
  } catch {
    return json({ error: "upstream" }, 502)
  }
}

function json(body: unknown, status: number, cache = "no-store"): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": cache },
  })
}
