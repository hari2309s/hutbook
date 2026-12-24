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

// The hut book (design 34), kept inside the trip: only people on this trip
// read it. A book shared with everyone who saves the hut is not built (it
// needs a shared hut document, moderation and a privacy decision). Pages are
// only added; one taken back is archived, never deleted. Added to the plan as
// `hutBook`, keyed by the stay's item id, then by page id.

export type BookPage = { text: string; by: PersonId; at: string; day: string; archived?: boolean }

export function addBookPage(itemId: string, pageId: string, page: BookPage): PlanChange {
  return (d) => {
    const text = page.text.trim()
    if (!text) return
    d.hutBook ??= {}
    d.hutBook[itemId] ??= {}
    d.hutBook[itemId]![pageId] = { text, by: page.by, at: page.at, day: page.day }
  }
}

/** Archives a page, or brings one back. */
export function setBookPageArchived(itemId: string, pageId: string, archived: boolean): PlanChange {
  return (d) => {
    const p = d.hutBook?.[itemId]?.[pageId]
    if (!p) return
    if (archived) p.archived = true
    else if (p.archived) delete p.archived
  }
}

/** The pages for a hut, newest first, leaving out archived ones. */
export function bookPages(doc: PlanDoc, itemId: string): (BookPage & { id: string })[] {
  return pagesOf(doc, itemId).filter((p) => !p.archived)
}

/** The archived pages for a hut, newest first. */
export function archivedBookPages(doc: PlanDoc, itemId: string): (BookPage & { id: string })[] {
  return pagesOf(doc, itemId).filter((p) => p.archived)
}

function pagesOf(doc: PlanDoc, itemId: string): (BookPage & { id: string })[] {
  return Object.entries(doc.hutBook?.[itemId] ?? {})
    .map(([id, p]) => ({ ...p, id }))
    .sort((a, b) => (b.day + b.at).localeCompare(a.day + a.at))
}
