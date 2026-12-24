// The name only: the rest of core brings Automerge, which waits for its WASM.
import { APP_NAME } from "@hutbook/core/brand"
import { deviceWord } from "../../deviceWord.js"
import type { JobSnapshot } from "./state.js"

// What the download line and the ending notices say (plan section 3.2,
// agreed by the owner on 24 December 2026, with "parts"). An area file says
// "{name}" where a trip map says "the map for {name}".

const MB = (b: number) => `${Math.round(b / 1e6)} MB`

function theMap(job: JobSnapshot): string {
  return job.kind === "trip" ? `the map for ${job.name}` : job.name
}

function TheMap(job: JobSnapshot): string {
  return job.kind === "trip" ? `The map for ${job.name}` : job.name
}

/** "136 of 6000 parts" or "136 of 340 MB", if known. */
function soFar(job: JobSnapshot): string | undefined {
  const p = job.progress
  if (!p) return undefined
  if (p.total) return `${p.done ?? 0} of ${p.total} parts`
  if (p.bytes) return `${Math.round(p.stored / 1e6)} of ${MB(p.bytes)}`
  return undefined
}

/** The progress line, for a job that hasn't ended. */
export function lineWords(job: JobSnapshot): string {
  const s = soFar(job)
  switch (job.state) {
    case "running":
      return job.kind === "trip" ? `Saving the map for ${job.name}${s ? `: ${s}` : ""}.` : `Saving ${job.name}${s ? `: ${s}` : ""}.`
    case "queued":
    case "preparing":
      return `Getting ready to save ${theMap(job)}.`
    case "checking":
      return `Checking ${theMap(job)}${s ? `: ${s}` : ""}.`
    case "held":
      if (job.reason === "elsewhere") return `${TheMap(job)} is saving in another window of ${APP_NAME}.`
      if (job.reason === "stretch") return `${TheMap(job)} waits while Stretch mode is on.`
      if (job.reason === "data") return `You’re on mobile data. ${TheMap(job)} waits until you tap Carry on.`
      return `Paused while ${APP_NAME} was in the background. Carrying on now.`
    case "offline":
      return `${TheMap(job)} waits for internet. It carries on by itself when you’re back online.`
    case "paused":
      return `${TheMap(job)} is paused${s ? ` at ${s}` : ""}.`
    default:
      return endingWords(job)
  }
}

/** Added to the line for the next job waiting. */
export function nextWords(job: JobSnapshot): string {
  return `Then ${theMap(job)}.`
}

/** An ending's notice. */
export function endingWords(job: JobSnapshot): string {
  const device = deviceWord()
  switch (job.state) {
    case "failed":
      return `${TheMap(job)} stopped.${job.words ? ` ${job.words}` : ""} Nothing saved is lost.`
    case "full": {
      const stored = job.progress?.stored
      return `This ${device} is full. ${TheMap(job)} stopped${stored ? ` at ${MB(stored)}` : ""}. Nothing saved is lost.`
    }
    case "damaged": {
      const n = job.bad ?? 0
      return n === 1 ? `1 part of ${theMap(job)} is damaged. Don’t set off yet.` : `${n} parts of ${theMap(job)} are damaged. Don’t set off yet.`
    }
    case "done":
      return job.kind === "trip" ? `The map for ${job.name} is ready. Every part was checked on this ${device}.` : `${job.name} is saved on this ${device}. It opens without internet.`
    default:
      return lineWords(job)
  }
}

/** The line offers Carry on when only a tap moves it; otherwise See it. */
export function lineAction(job: JobSnapshot): "carryOn" | "see" {
  return job.state === "paused" || (job.state === "held" && (job.reason === "stretch" || job.reason === "data")) ? "carryOn" : "see"
}

/** The See it link's name for screen readers, starting with the words on it. */
export function seeLabel(job: JobSnapshot): string {
  return job.kind === "trip" ? `See it: the map download for ${job.name}` : `See it: the download for ${job.name}`
}

/** Endings that are warnings: shown with the red edge. */
export function isWarning(job: JobSnapshot): boolean {
  return job.state === "failed" || job.state === "full" || job.state === "damaged"
}
