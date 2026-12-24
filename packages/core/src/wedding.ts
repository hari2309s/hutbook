import type { PersonId, PlanChange, PlanDoc, PlanItem } from "./plan.js"

// Designs 27 and 28: guests of a wedding or other celebration, with no
// server (D30, D34). Each guest gets a page file; their answers come back as
// a short reply they send themselves, which the host pastes into the app.
// Guests are archived, never removed. A reply replaces the guest's last
// one as a whole.

export type Food = "all" | "vegetarian" | "vegan"
export type Answer = "yes" | "no"

export type Guest = {
  id: string
  name: string
  /** The parts they're invited to, by item id. Missing: every part for guests. */
  invited?: string[]
  reply?: GuestReply
  by: PersonId
  addedAt: string
  archived?: boolean
}

export type GuestReply = {
  answers: Record<string, Answer>
  food?: Food
  /** What they can't eat, as they wrote it. */
  cantEat?: string
  /** When the guest made the reply, by their own clock. */
  madeAt: string
  /** When it was put into the trip, by this phone's clock. */
  arrivedAt: string
}

export function addGuest(g: { id: string; name: string; by: PersonId; at: string }): PlanChange {
  return (d) => {
    if (!d.guests) d.guests = {}
    if (!d.guests[g.id]) d.guests[g.id] = { id: g.id, name: g.name, by: g.by, addedAt: g.at }
  }
}

export function setGuestArchived(id: string, archived: boolean): PlanChange {
  return (d) => {
    const g = d.guests?.[id]
    if (!g) return
    if (archived) g.archived = true
    else if (g.archived) delete g.archived
  }
}

/** Puts a guest's reply in the trip, replacing their last one. Older replies don't replace newer ones. */
export function setGuestReply(id: string, reply: GuestReply): PlanChange {
  return (d) => {
    const g = d.guests?.[id]
    if (!g) return
    if (g.reply && g.reply.madeAt > reply.madeAt) return
    const r: GuestReply = { answers: { ...reply.answers }, madeAt: reply.madeAt, arrivedAt: reply.arrivedAt }
    if (reply.food) r.food = reply.food
    if (reply.cantEat) r.cantEat = reply.cantEat
    g.reply = r
  }
}

/** Marks a planned item as a part guests are invited to (design 27). */
export function setForGuests(itemId: string, on: boolean): PlanChange {
  return (d) => {
    const item = d.items[itemId]
    if (!item) return
    if (on) item.forGuests = true
    else if (item.forGuests) delete item.forGuests
  }
}

/** The parts for guests, in day and time order. */
export function guestParts(d: PlanDoc): PlanItem[] {
  return Object.values(d.items)
    .filter((i) => i.forGuests && !i.archived && i.slot.day)
    .sort((a, b) => a.slot.day!.localeCompare(b.slot.day!) || (a.time?.local ?? "").localeCompare(b.time?.local ?? "") || a.slot.order.localeCompare(b.slot.order))
}

export function guests(d: PlanDoc): Guest[] {
  return Object.values(d.guests ?? {})
    .filter((g) => !g.archived)
    .sort((a, b) => a.name.localeCompare(b.name))
}

/** Archived guests, to bring back. */
export function archivedGuests(d: PlanDoc): Guest[] {
  return Object.values(d.guests ?? {})
    .filter((g) => g.archived)
    .sort((a, b) => a.name.localeCompare(b.name))
}

/** The parts one guest is invited to. */
export function partsFor(d: PlanDoc, g: Guest): PlanItem[] {
  const all = guestParts(d)
  return g.invited ? all.filter((p) => g.invited!.includes(p.id)) : all
}

export type Replies = {
  invited: number
  /** Said yes to at least one part. */
  coming: number
  /** Said no to every part they answered, and answered all. */
  cantCome: number
  noReply: Guest[]
  perPart: { item: PlanItem; yes: number }[]
  food: Record<Food, number>
  cantEat: { name: string; what: string }[]
  lastArrived?: string
}

/** Counts, always from the replies themselves (balances-style: never stored). */
export function replies(d: PlanDoc): Replies {
  const list = guests(d)
  const parts = guestParts(d)
  const out: Replies = { invited: list.length, coming: 0, cantCome: 0, noReply: [], perPart: parts.map((item) => ({ item, yes: 0 })), food: { all: 0, vegetarian: 0, vegan: 0 }, cantEat: [] }
  for (const g of list) {
    const r = g.reply
    if (!r) {
      out.noReply.push(g)
      continue
    }
    const yes = Object.values(r.answers).some((a) => a === "yes")
    if (yes) out.coming++
    else out.cantCome++
    for (const p of out.perPart) if (r.answers[p.item.id] === "yes") p.yes++
    if (yes) out.food[r.food ?? "all"]++
    if (yes && r.cantEat) out.cantEat.push({ name: g.name, what: r.cantEat })
    if (!out.lastArrived || r.arrivedAt > out.lastArrived) out.lastArrived = r.arrivedAt
  }
  return out
}

// ---------------------------------------------------------------- the reply a guest sends back

const PREFIX = "HUTBOOK-REPLY "

export type ReplyCode = { trip: string; guest: string; answers: Record<string, Answer>; food?: Food; cantEat?: string; madeAt: string }

// Base64url by hand: core has no browser or Node globals (globals.d.ts).
const ABC = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"
function b64(s: string): string {
  const bytes = new TextEncoder().encode(s)
  let out = ""
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i]! << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0)
    out += ABC[(n >> 18) & 63]! + ABC[(n >> 12) & 63]! + (i + 1 < bytes.length ? ABC[(n >> 6) & 63]! : "") + (i + 2 < bytes.length ? ABC[n & 63]! : "")
  }
  return out
}
function unb64(s: string): string {
  const bytes: number[] = []
  let n = 0
  let bits = 0
  for (const ch of s) {
    const v = ABC.indexOf(ch)
    if (v < 0) throw new Error("not a reply")
    n = (n << 6) | v
    bits += 6
    if (bits >= 8) {
      bits -= 8
      bytes.push((n >> bits) & 255)
    }
  }
  return new TextDecoder().decode(Uint8Array.from(bytes))
}

export function replyCode(r: ReplyCode): string {
  return PREFIX + b64(JSON.stringify({ v: 1, t: r.trip, g: r.guest, a: r.answers, f: r.food, c: r.cantEat, m: r.madeAt }))
}

/** Finds a reply code anywhere in pasted text, or nothing. */
export function readReplyCode(text: string): ReplyCode | null {
  const at = text.indexOf(PREFIX)
  if (at < 0) return null
  const body = text.slice(at + PREFIX.length).match(/^[A-Za-z0-9_-]+/)?.[0]
  if (!body) return null
  try {
    const o = JSON.parse(unb64(body)) as { v?: number; t?: unknown; g?: unknown; a?: unknown; f?: unknown; c?: unknown; m?: unknown }
    if (o.v !== 1 || typeof o.t !== "string" || typeof o.g !== "string" || typeof o.m !== "string" || !o.a || typeof o.a !== "object") return null
    const answers: Record<string, Answer> = {}
    for (const [k, v] of Object.entries(o.a as Record<string, unknown>)) if (v === "yes" || v === "no") answers[k] = v
    const food = o.f === "all" || o.f === "vegetarian" || o.f === "vegan" ? o.f : undefined
    return { trip: o.t, guest: o.g, answers, ...(food ? { food } : {}), ...(typeof o.c === "string" && o.c.trim() ? { cantEat: o.c.trim().slice(0, 200) } : {}), madeAt: o.m }
  } catch {
    return null
  }
}

