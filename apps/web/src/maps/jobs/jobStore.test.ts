import { describe, expect, it } from "vitest"
import { MemoryJobStore, type JobStore } from "./jobStore.js"
import { newJob, next, type MapJob } from "./machine.js"

// What every job store must do. Run here against the in-memory one: vitest
// has no IndexedDB, and fake-indexeddb would be a new dependency. The
// IndexedDB one is covered by the browser tests once the runner uses it.

const AT = "2026-12-24T10:00:00.000Z"
const trip = newJob({ id: "area-1", kind: "trip", name: "Lofoten", tripId: "t1" }, AT)
const file = newJob(
  {
    id: "alps",
    kind: "file",
    name: "Alps",
    info: { id: "alps", name: "Alps", about: "The Alps", bounds: [5, 44, 16, 48], bytes: 340e6, builtAt: "2026-12-20", source: "OpenStreetMap", file: "alps-20261220.pmtiles" },
  },
  "2026-12-24T10:00:01.000Z",
)

function contract(name: string, make: () => JobStore) {
  describe(name, () => {
    it("keeps jobs and gives them back", async () => {
      const store = make()
      await store.put(trip)
      await store.put(file)
      const all = await store.all()
      expect(all.sort((a, b) => a.id.localeCompare(b.id))).toEqual([file, trip])
    })

    it("replaces a job by its id", async () => {
      const store = make()
      await store.put(trip)
      const paused = next(trip, { type: "pause" }) as MapJob
      await store.put(paused)
      expect(await store.all()).toEqual([paused])
    })

    it("keeps an area file's list entry, so it can carry on without the list", async () => {
      const store = make()
      await store.put(file)
      expect((await store.all())[0]?.info?.file).toBe("alps-20261220.pmtiles")
    })

    it("removes one job, or all of them", async () => {
      const store = make()
      await store.put(trip)
      await store.put(file)
      await store.remove(trip.id)
      expect((await store.all()).map((j) => j.id)).toEqual(["alps"])
      await store.clear()
      expect(await store.all()).toEqual([])
    })

    it("keeps a copy: changing a job afterwards changes nothing stored", async () => {
      const store = make()
      const job = { ...trip }
      await store.put(job)
      job.state = "done"
      const [stored] = await store.all()
      expect(stored?.state).toBe("queued")
      stored!.name = "Changed"
      expect((await store.all())[0]?.name).toBe("Lofoten")
    })
  })
}

contract("the in-memory job store", () => new MemoryJobStore())
