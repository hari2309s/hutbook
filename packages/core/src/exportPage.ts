import { APP_NAME, SLATE, INK } from "./brand.js"
import {
  activeKinds,
  itemFiles,
  itemsOn,
  itemsOutsideDates,
  bookMemoriesOn,
  tripDays,
  type PlanDoc,
  type PlanItem,
  type TripKind,
} from "./plan.js"

// Trips as one plain web page: readable in any browser, printable, with no
// app, script or network. Everything is written as people typed it, escaped.
// Positions show with their source. Archived items are left out and counted.
// A trip can come from someone else's phone or file, so nothing in it is
// trusted: text is escaped, positions are written only as real numbers, and
// the page itself forbids every script and request.

const KIND_NAMES: Record<TripKind, string> = {
  remote: "Far from roads",
  train: "By train",
  car: "By car",
  family: "With kids or grandparents",
  celebration: "A celebration",
}

const ITEM_KIND: Record<PlanItem["kind"], string> = { note: "", place: "Place", stay: "Stay", transit: "Travel" }
const itemKind = (k: string) => (Object.hasOwn(ITEM_KIND, k) ? ITEM_KIND[k as PlanItem["kind"]] : "")

export function escapeHtml(s: string): string {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!)
}

/**
 * A value as JSON that is safe inside an inline <script>: a name holding
 * "</script>" or "<!--" can't end the script or start a comment.
 */
// <, >, & and the two characters JavaScript once read as line ends
// (U+2028, U+2029), built from their codes so this file holds none of them.
const SCRIPT_UNSAFE = new RegExp(`[<>&${String.fromCharCode(0x2028, 0x2029)}]`, "g")

export function scriptJson(v: unknown): string {
  return (JSON.stringify(v) ?? "null").replace(SCRIPT_UNSAFE, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`)
}

/** "46.5, 13.8" exactly as stored, never rounded; nothing if either isn't a real position. */
function position(p: { lat: unknown; lon: unknown }): string | undefined {
  const ok = (v: unknown, max: number): v is number => typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= max
  return ok(p.lat, 90) && ok(p.lon, 180) ? `${String(p.lat)}, ${String(p.lon)}` : undefined
}

function whereLine(where: NonNullable<PlanDoc["where"]>): string {
  const at = position(where)
  return `Where: ${escapeHtml(where.name)}${at ? `, position from ${escapeHtml(where.source)}: ${at}` : ""}`
}

const dayFormat = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long", year: "numeric" })
const longDay = (date: string) => dayFormat.format(new Date(`${date}T00:00:00Z`)).replace(",", "")

export type ExportTrip = { plan: PlanDoc; archived?: boolean }

export type ExportOptions = {
  /** ISO time the page was made. */
  exportedAt: string
  /** Device ID of the person exporting, so their items read "You". */
  me: string
  /**
   * A page for someone who only looks (design 09, D30): the days and places,
   * with no notes, no lines to remember, no names and no tickets. Money is
   * never on any page.
   */
  lookOnly?: boolean
}

function who(plan: PlanDoc, person: string, me: string): string {
  return person === me ? "You" : plan.members[person]?.name || "Someone"
}

function itemHtml(plan: PlanDoc, item: PlanItem, me: string, look: boolean): string {
  const e = escapeHtml
  const bits = [item.time ? `<b>${e(item.time.local)}</b>` : "", itemKind(item.kind) ? `<i>${itemKind(item.kind)}</i>` : ""].filter(Boolean)
  const lines = [`<p class="t">${bits.length ? bits.join(" · ") + " · " : ""}${e(item.text) || "(no words)"}</p>`]
  const meta = look ? [] : [`Added by ${e(who(plan, item.by, me))}`]
  if (item.time) meta.push(`time zone ${e(item.time.tz.replaceAll("_", " "))}`)
  if (meta.length) lines.push(`<p class="m">${look ? "Time " : ""}${meta.join(", ")}</p>`)
  const at = item.place && position(item.place)
  if (at) lines.push(`<p class="m">Position from ${e(item.place!.source)}: ${at}</p>`)
  if (!look) {
    for (const f of itemFiles(item)) {
      lines.push(`<p class="m">Ticket saved in ${APP_NAME}: ${e(f.name)}</p>`)
    }
  }
  return `<li>${lines.join("")}</li>`
}

function listHtml(plan: PlanDoc, items: PlanItem[], me: string, look = false): string {
  const shown = look ? items.filter((i) => i.kind !== "note") : items
  return shown.length ? `<ul>${shown.map((i) => itemHtml(plan, i, me, look)).join("")}</ul>` : `<p class="m">Nothing planned.</p>`
}

/** The days and places only, for someone who just looks. */
function lookHtml(plan: PlanDoc): string {
  const e = escapeHtml
  const out: string[] = [`<section><h1>${e(plan.name) || "Trip"}</h1>`]
  const facts: string[] = [plan.dates ? `${longDay(plan.dates.start)} to ${longDay(plan.dates.end)}` : "No dates yet"]
  if (plan.where) facts.push(whereLine(plan.where))
  out.push(`<p class="m">${facts.join("<br>")}</p>`)
  for (const day of tripDays(plan)) {
    const title = plan.dayTitles[day]
    out.push(`<h2>${longDay(day)}${title ? `: ${e(title)}` : ""}</h2>`, listHtml(plan, itemsOn(plan, day), "", true))
  }
  out.push(`</section>`)
  return out.join("\n")
}

function tripHtml({ plan, archived }: ExportTrip, me: string): string {
  const e = escapeHtml
  const out: string[] = [`<section><h1>${e(plan.name) || "Trip"}${archived ? " <small>(archived)</small>" : ""}</h1>`]
  const facts: string[] = []
  facts.push(plan.dates ? `${longDay(plan.dates.start)} to ${longDay(plan.dates.end)}` : "No dates yet")
  if (plan.where) facts.push(whereLine(plan.where))
  const kinds = activeKinds(plan)
  if (kinds.length) facts.push(kinds.map((k) => KIND_NAMES[k]).join(", "))
  const people = Object.values(plan.members).map((m) => m.name).filter(Boolean)
  if (people.length) facts.push(`People: ${people.map(e).join(", ")}`)
  out.push(`<p class="m">${facts.join("<br>")}</p>`)

  for (const day of tripDays(plan)) {
    const title = plan.dayTitles[day]
    out.push(`<h2>${longDay(day)}${title ? `: ${e(title)}` : ""}</h2>`, listHtml(plan, itemsOn(plan, day), me))
    for (const m of bookMemoriesOn(plan, day)) out.push(`<p class="r">“${e(m.text)}”, ${e(who(plan, m.person, me))}</p>`)
  }
  const loose = itemsOn(plan, null)
  if (loose.length) out.push(`<h2>Not on a day yet</h2>`, listHtml(plan, loose, me))
  const outside = itemsOutsideDates(plan)
  if (outside.length) out.push(`<h2>On days no longer in the trip</h2>`, listHtml(plan, outside, me))
  const archivedItems = Object.values(plan.items).filter((i) => i.archived).length
  if (archivedItems) out.push(`<p class="m">${archivedItems} archived ${archivedItems === 1 ? "item is" : "items are"} not shown.</p>`)
  out.push(`</section>`)
  return out.join("\n")
}

/** A whole web page holding the trips. */
export function exportPage(trips: ExportTrip[], o: ExportOptions): string {
  const made = new Date(o.exportedAt)
  const stamp = `${made.toISOString().slice(0, 10)} ${made.toISOString().slice(11, 16)} UTC`
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${APP_NAME}: ${trips.length === 1 ? escapeHtml(trips[0]!.plan.name) : "your trips"}</title>
<style>
body { margin: 0 auto; max-width: 720px; padding: 24px 16px 48px; color: ${INK}; font: 16px/1.45 -apple-system, "Segoe UI", Roboto, sans-serif; }
h1 { margin: 32px 0 4px; font-size: 26px; color: ${SLATE}; }
h2 { margin: 24px 0 6px; font-size: 18px; border-bottom: 1px solid #C7B8AC; padding-bottom: 4px; }
ul { margin: 0; padding: 0; list-style: none; }
li { padding: 8px 0; border-bottom: 1px solid #D8C8BB; break-inside: avoid; }
p { margin: 0; }
.t { font-weight: 700; }
.t i { font-style: normal; color: #464E57; font-weight: 400; }
.m { color: #464E57; font-size: 14px; }
.r { margin: 6px 0 0; font-style: italic; }
small { font-size: 15px; color: #464E57; font-weight: 400; }
header p { color: #464E57; font-size: 14px; }
section + section { break-before: page; }
</style>
</head>
<body>
<header><p>From ${APP_NAME}, made ${stamp}. ${o.lookOnly ? "A copy to look at: the days and places only, as they were when it was made." : "A copy for reading and printing: changes here don’t go back into the app."} Times are the plan, not a live timetable.</p></header>
${trips.map((t) => (o.lookOnly ? lookHtml(t.plan) : tripHtml(t, o.me))).join("\n")}
</body>
</html>
`
}
