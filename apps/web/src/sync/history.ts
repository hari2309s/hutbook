import * as A from "@automerge/automerge"
import type { PlanDoc } from "@hutbook/core"
import type { DocHandle } from "@automerge/automerge-repo"

// A trip's history, for "What changed" (design 29). Every change made on
// this phone carries a short note saying which phone made it (and, for an
// undo, which change it undoes). Changes made before this note existed, or
// by older versions, have no name: they show as "Someone".

let author: string | undefined

/** Called once the phone's identity is known. */
export function setAuthor(deviceId: string) {
  author = deviceId
}

export type ChangeNote = { undo?: string }

export function changeOptions(note?: ChangeNote): { message: string } | undefined {
  if (!author) return undefined
  return { message: JSON.stringify({ by: author, ...note }) }
}

export type Step = {
  hash: string
  deps: string[]
  /** From the clock of the phone that made it, in milliseconds. */
  time: number
  by?: string
  undo?: string
}

function docOf(handle: DocHandle<PlanDoc, any>): A.Doc<PlanDoc> {
  return handle.doc() as A.Doc<PlanDoc>
}

/** Every change to the trip, oldest first as Automerge orders them. */
export function planSteps(handle: DocHandle<PlanDoc, any>): Step[] {
  return A.getAllChanges(docOf(handle)).map((raw) => {
    const c = A.decodeChange(raw)
    let note: { by?: unknown; undo?: unknown } = {}
    try {
      note = c.message ? JSON.parse(c.message) : {}
    } catch {
      // A message that isn't ours: no name.
    }
    return {
      hash: c.hash,
      deps: c.deps,
      time: c.time * 1000,
      by: typeof note.by === "string" ? note.by : undefined,
      undo: typeof note.undo === "string" ? note.undo : undefined,
    }
  })
}

/** The trip as it was at these heads. Nothing can be changed in it. */
export function planAt(handle: DocHandle<PlanDoc, any>, heads: string[]): Partial<PlanDoc> {
  if (heads.length === 0) return {}
  return A.view(docOf(handle), heads) as Partial<PlanDoc>
}

/** The heads of everything made up to `time` (by each phone's clock), or null if the trip didn't exist yet. */
export function headsAt(steps: Step[], time: number): string[] | null {
  const upTo = steps.filter((s) => s.time <= time)
  if (upTo.length === 0) return null
  const used = new Set(upTo.flatMap((s) => s.deps))
  return upTo.filter((s) => !used.has(s.hash)).map((s) => s.hash)
}
