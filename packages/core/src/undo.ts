import { reverseCost } from "./money.js"
import type { PersonId, PlanChange, PlanDoc } from "./plan.js"

// Undo for "What changed" (design 29). Undoing adds a new change: it puts
// back only the values the old change set, and only if nobody has changed
// them since, so nobody's later work is lost. Things that were added are
// archived, never removed. A cost is undone with a reversing entry (money
// is only ever added), and a correction can't be undone.

type Json = unknown
type Path = string[]
type Op = { path: Path; from: Json; to: Json }

export type UndoResult =
  | { ok: true; change: PlanChange }
  | { ok: false; why: "changed-since" | "money" | "nothing" }

const TOP = ["name", "dates", "where", "kinds"] as const
/** Collections of things that are archived, never removed. */
const ARCHIVED = new Set(["items", "packing", "companions"])
/** Fields that are one entry per person or per file: undone key by key. */
const PER_KEY = new Set(["votes", "claims", "files", "options", "picks"])

const json = (v: Json) => JSON.stringify(v ?? null)
const eq = (a: Json, b: Json) => json(a) === json(b)
const obj = (v: Json): Record<string, Json> => (v && typeof v === "object" ? (v as Record<string, Json>) : {})
const keys = (...vs: Json[]) => [...new Set(vs.flatMap((v) => Object.keys(obj(v))))]

function at(doc: Json, path: Path): Json {
  let v: Json = doc
  for (const p of path) v = obj(v)[p]
  return v
}

/**
 * The change that undoes going from `before` to `after`, applied to the
 * trip as it is now (`current`).
 */
export function undoStep(before: Partial<PlanDoc>, after: Partial<PlanDoc>, current: PlanDoc, by: { person: PersonId; at: string; newId: () => string }): UndoResult {
  const ops: Op[] = []
  const reversals: string[] = []

  for (const k of TOP) if (!eq(before[k], after[k])) ops.push({ path: [k], from: after[k], to: before[k] })

  for (const c of ["items", "packing", "companions", "members", "dayTitles"] as const) {
    const b = obj(before[c])
    const a = obj(after[c])
    for (const key of keys(b, a)) {
      const bv = b[key]
      const av = a[key]
      if (eq(bv, av) || av === undefined) continue
      if (bv === undefined) {
        // Added by that change: archive it, or clear a day title.
        if (ARCHIVED.has(c)) ops.push({ path: [c, key, "archived"], from: obj(av).archived, to: true })
        else if (c === "dayTitles") ops.push({ path: [c, key], from: av, to: undefined })
        continue
      }
      if (typeof av !== "object" || typeof bv !== "object") {
        ops.push({ path: [c, key], from: av, to: bv })
        continue
      }
      for (const f of keys(bv, av)) {
        const bf = obj(bv)[f]
        const af = obj(av)[f]
        if (eq(bf, af)) continue
        if (PER_KEY.has(f)) {
          for (const s of keys(bf, af)) if (!eq(obj(bf)[s], obj(af)[s])) ops.push({ path: [c, key, f, s], from: obj(af)[s], to: obj(bf)[s] })
        } else ops.push({ path: [c, key, f], from: af, to: bf })
      }
    }
  }

  // Who drives a leg is one value, replaced whole.
  for (const key of keys(before.drives, after.drives)) {
    const bv = obj(before.drives)[key]
    const av = obj(after.drives)[key]
    if (!eq(bv, av)) ops.push({ path: ["drives", key], from: av, to: bv })
  }

  // Each hut detail is one value, replaced whole.
  for (const item of keys(before.huts, after.huts)) {
    const bh = obj(obj(before.huts)[item])
    const ah = obj(obj(after.huts)[item])
    for (const f of keys(bh, ah)) if (!eq(bh[f], ah[f])) ops.push({ path: ["huts", item, f], from: ah[f], to: bh[f] })
  }

  // A hut book page that change added is archived; an archived one comes back.
  for (const item of keys(before.hutBook, after.hutBook)) {
    const bb = obj(obj(before.hutBook)[item])
    const ab = obj(obj(after.hutBook)[item])
    for (const id of keys(bb, ab)) {
      if (eq(bb[id], ab[id]) || ab[id] === undefined) continue
      if (bb[id] === undefined) ops.push({ path: ["hutBook", item, id, "archived"], from: obj(ab[id]).archived, to: true })
      else ops.push({ path: ["hutBook", item, id, "archived"], from: obj(ab[id]).archived, to: obj(bb[id]).archived })
    }
  }

  const bc = obj(before.costs)
  const ac = obj(after.costs)
  for (const key of keys(bc, ac)) {
    if (bc[key] !== undefined || ac[key] === undefined) continue
    if (obj(ac[key]).reverses) return { ok: false, why: "money" }
    reversals.push(key)
  }

  if (ops.length === 0 && reversals.length === 0) return { ok: false, why: "nothing" }
  if (ops.some((o) => !eq(at(current, o.path), o.from))) return { ok: false, why: "changed-since" }
  if (reversals.some((id) => Object.values(current.costs ?? {}).some((c) => c.reverses === id))) return { ok: false, why: "changed-since" }

  const change: PlanChange = (d) => {
    for (const o of ops) put(d, o.path, o.to)
    for (const id of reversals) reverseCost(id, { id: by.newId(), by: by.person, at: by.at })(d)
  }
  return { ok: true, change }
}

/** Sets a value deep inside the document, or removes the key when `value` is undefined. */
function put(doc: Record<string, any>, path: Path, value: Json) {
  let o = doc
  for (const p of path.slice(0, -1)) {
    if (o[p] === undefined || o[p] === null || typeof o[p] !== "object") {
      if (value === undefined) return
      o[p] = {}
    }
    o = o[p]
  }
  const last = path.at(-1)!
  if (value === undefined) {
    if (last in o) delete o[last]
  } else o[last] = JSON.parse(JSON.stringify(value))
}
