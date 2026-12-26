import type { PlanDoc, PlanItem } from "@hutbook/core"
import { motion } from "motion/react"
import { useState } from "react"
import { stagger } from "../motion.js"
import { tripHref } from "../nav.js"
import type { Device } from "../sync/device.js"
import { useMyTrips } from "../sync/trips.js"
import { formatDay, formatRange } from "./format.js"
import { deviceWord } from "../deviceWord.js"
import { FIELD, FIELD_LABEL, INPUT } from "../ui/classes.js"

// Design 10: search your trips. Only what's on this phone: trips, places,
// bookings and notes. Nothing is sent anywhere, so it works offline.

type Hit = { key: string; name: string; sub: string; href: string }

const KIND_WORDS: Record<PlanItem["kind"], string> = { note: "Note", place: "Place", stay: "Booking", transit: "Travel" }

export function SearchView({ device }: { device: Device }) {
  // Search covers archived trips too, so they open here.
  const trips = useMyTrips(device, { archived: true })
  const [q, setQ] = useState("")
  const words = q.trim().toLowerCase()
  const hits = words && trips.state === "open" ? search(trips.value, words) : []
  return (
    <section aria-label="Search your trips" className="search">
      <label className={FIELD}>
        <span className={FIELD_LABEL}>A place, person or booking</span>
        <input className={`${INPUT} appearance-none [&::-webkit-search-cancel-button]:hidden`} type="search" value={q} autoFocus enterKeyHint="search" onChange={(e) => setQ(e.target.value)} />
      </label>
      {words && (
        <p className="mt-3 min-h-5 text-muted text-15" role="status">
          {hits.length === 0 ? "" : hits.length === 1 ? "1 result" : `${hits.length} results`}
        </p>
      )}
      {hits.length > 0 && (
        <ul className="mt-2 mb-0 p-0 list-none border-b border-line-soft">
          {hits.slice(0, 50).map((h, n) => (
            <motion.li key={h.key} {...stagger(Math.min(n, 8))}>
              <a className="flex items-center justify-between gap-3 min-h-[54px] pt-[5px] pb-1 border-t border-line-soft no-underline leading-page" href={h.href}>
                <span>
                  <span className="block pt-nudge text-17">{h.name}</span>
                  <span className="block text-muted text-14">{h.sub}</span>
                </span>
                <svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M7 4L12 9L7 14" />
                </svg>
              </a>
            </motion.li>
          ))}
        </ul>
      )}
      {words && hits.length === 0 && <p className="mt-4 text-16 leading-[1.4]">Nothing on this {deviceWord()} matches. Try a shorter word, or a place or person’s name.</p>}
      <p className="mt-6 text-muted text-14 leading-[1.4]">Searches your trips, bookings, notes and people on this {deviceWord()}. It works offline, and nobody sees what you look for.</p>
    </section>
  )
}

function search(trips: { id: string; plan: PlanDoc; archived?: boolean }[], words: string): Hit[] {
  const has = (t: string | undefined) => !!t && t.toLowerCase().includes(words)
  const hits: Hit[] = []
  for (const { id, plan } of trips) {
    const people = Object.values(plan.members)
      .map((m) => m.name)
      .filter(Boolean)
    if (has(plan.name) || has(plan.where?.name) || people.some(has)) {
      hits.push({ key: id, name: plan.name, sub: `Trip, ${formatRange(plan.dates)}`, href: tripHref(id) })
    }
    for (const item of Object.values(plan.items)) {
      if (item.archived) continue
      if (!has(item.text) && !has(item.place?.name)) continue
      const day = item.slot.day
      const where = day ? formatDay(day) : "not on a day yet"
      hits.push({
        key: `${id}/${item.id}`,
        name: item.text || item.place?.name.split(",")[0] || KIND_WORDS[item.kind],
        sub: `${KIND_WORDS[item.kind]}, ${plan.name}, ${where}`,
        href: tripHref(id, day ?? "none"),
      })
    }
  }
  return hits
}
