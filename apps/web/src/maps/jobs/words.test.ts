import { describe, expect, it } from "vitest"
import { newJob, type MapJob } from "./machine.js"
import type { JobSnapshot } from "./state.js"
import { endingWords, lineAction, lineWords, nextWords } from "./words.js"

// The agreed wording (plan 3.2). With no screen to measure, the device is "phone".

const AT = "2026-12-24T10:00:00.000Z"
const trip = (f: Partial<MapJob> & { progress?: JobSnapshot["progress"] } = {}): JobSnapshot => ({ ...newJob({ id: "a", kind: "trip", name: "Lofoten", tripId: "t" }, AT), ...f })
const file = (f: Partial<MapJob> & { progress?: JobSnapshot["progress"] } = {}): JobSnapshot => ({ ...newJob({ id: "alps", kind: "file", name: "Alps" }, AT), ...f })

describe("download words", () => {
  it("say how far a download has got", () => {
    expect(lineWords(trip({ state: "running", progress: { stored: 0, bytes: 0, done: 136, total: 6000 } }))).toBe("Saving the map for Lofoten: 136 of 6000 parts.")
    expect(lineWords(file({ state: "running", progress: { stored: 136e6, bytes: 340e6 } }))).toBe("Saving Alps: 136 of 340 MB.")
    expect(lineWords(trip({ state: "checking", progress: { stored: 0, bytes: 0, done: 10, total: 6000 } }))).toBe("Checking the map for Lofoten: 10 of 6000 parts.")
    expect(lineWords(trip({ state: "preparing" }))).toBe("Getting ready to save the map for Lofoten.")
    expect(nextWords(file())).toBe("Then Alps.")
  })

  it("say why a download waits, and what carries it on", () => {
    expect(lineWords(trip({ state: "held", reason: "hidden" }))).toBe("Paused while Hutbook was in the background. Carrying on now.")
    expect(lineWords(trip({ state: "held", reason: "elsewhere" }))).toBe("The map for Lofoten is saving in another window of Hutbook.")
    expect(lineWords(file({ state: "held", reason: "stretch" }))).toBe("Alps waits while Stretch mode is on.")
    expect(lineWords(trip({ state: "held", reason: "data" }))).toBe("You’re on mobile data. The map for Lofoten waits until you tap Carry on.")
    expect(lineWords(trip({ state: "offline" }))).toBe("The map for Lofoten waits for internet. It carries on by itself when you’re back online.")
    expect(lineWords(trip({ state: "paused", progress: { stored: 0, bytes: 0, done: 136, total: 6000 } }))).toBe("The map for Lofoten is paused at 136 of 6000 parts.")
    expect(lineAction(trip({ state: "paused" }))).toBe("carryOn")
    expect(lineAction(trip({ state: "held", reason: "stretch" }))).toBe("carryOn")
    expect(lineAction(trip({ state: "offline" }))).toBe("see")
  })

  it("say how a download ended", () => {
    expect(endingWords(trip({ state: "failed", words: "The server can’t be reached." }))).toBe("The map for Lofoten stopped. The server can’t be reached. Nothing saved is lost.")
    expect(endingWords(trip({ state: "full", progress: { stored: 212e6, bytes: 0 } }))).toBe("This phone is full. The map for Lofoten stopped at 212 MB. Nothing saved is lost.")
    expect(endingWords(trip({ state: "damaged", bad: 3 }))).toBe("3 parts of the map for Lofoten are damaged. Don’t set off yet.")
    expect(endingWords(trip({ state: "damaged", bad: 1 }))).toBe("1 part of the map for Lofoten is damaged. Don’t set off yet.")
    expect(endingWords(trip({ state: "done" }))).toBe("The map for Lofoten is ready. Every part was checked on this phone.")
    expect(endingWords(file({ state: "done" }))).toBe("Alps is saved on this phone. It opens without internet.")
  })
})
