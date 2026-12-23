import type { PersonId, PlanChange, PlanDoc } from "./plan.js"

// Hut details (design 33), written by people on the trip: there's no hut
// database. Each detail is one value with who wrote it and when, replaced
// whole, so two people changing different details both keep theirs.
// Added to the plan as `huts`, keyed by the stay's item id (changes only add fields).

export const HUT_FIELDS = ["sleeps", "water", "heat", "toilet", "signal"] as const
export type HutField = (typeof HUT_FIELDS)[number]

export type HutDetail = { text: string; by: PersonId; at: string }
export type HutDetails = Partial<Record<HutField, HutDetail>>

export function setHutDetail(itemId: string, field: HutField, detail: HutDetail): PlanChange {
  return (d) => {
    d.huts ??= {}
    d.huts[itemId] ??= {}
    d.huts[itemId]![field] = { text: detail.text.trim(), by: detail.by, at: detail.at }
  }
}

export function hutDetails(doc: PlanDoc, itemId: string): HutDetails {
  return doc.huts?.[itemId] ?? {}
}

/** The newest detail anyone wrote: who last checked, and when. */
export function hutLastChecked(doc: PlanDoc, itemId: string): HutDetail | undefined {
  let last: HutDetail | undefined
  for (const f of HUT_FIELDS) {
    const v = doc.huts?.[itemId]?.[f]
    if (v && (!last || v.at > last.at)) last = v
  }
  return last
}
