// The optional account's server, Supabase (D21), reached through our own
// address so the phone talks only to us (rule 5). Passes requests through
// unchanged and keeps nothing. Never logs: these carry sign-in tokens and
// trip copies.

export const config = { runtime: "edge" }

/** Only these headers go to Supabase and back. */
const UP = ["apikey", "authorization", "content-type", "x-client-info", "x-upsert", "cache-control", "range", "prefer", "accept", "accept-profile", "content-profile", "x-supabase-api-version"]
const DOWN = ["content-type", "content-length", "content-range", "location", "cache-control", "etag", "last-modified"]

export default async function handler(req: Request): Promise<Response> {
  const base = process.env.SUPABASE_URL
  if (!base) return new Response("Accounts aren’t set up.", { status: 503 })
  const url = new URL(req.url)
  const path = url.searchParams.get("path") ?? ""
  // Only Supabase's own services, never an arbitrary address.
  if (!/^(auth|storage)\/v1\/[\w\-./]*$/.test(path) || path.includes("..")) return new Response("Not found", { status: 404 })
  url.searchParams.delete("path")
  const target = `${base.replace(/\/$/, "")}/${path}${url.searchParams.size ? `?${url.searchParams}` : ""}`

  const headers = new Headers()
  for (const h of UP) {
    const v = req.headers.get(h)
    if (v) headers.set(h, v)
  }
  const hasBody = req.method !== "GET" && req.method !== "HEAD"
  const r = await fetch(target, {
    method: req.method,
    headers,
    body: hasBody ? req.body : undefined,
    redirect: "manual",
    // Stream uploads instead of holding them.
    ...(hasBody ? { duplex: "half" } : {}),
  } as RequestInit)

  const out = new Headers({ "cache-control": "no-store" })
  for (const h of DOWN) {
    const v = r.headers.get(h)
    if (v) out.set(h, v)
  }
  return new Response(r.body, { status: r.status, headers: out })
}
