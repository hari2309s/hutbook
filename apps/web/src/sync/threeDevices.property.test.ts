import { Repo } from "@automerge/automerge-repo"
import { SubductionBackend } from "@automerge/automerge-repo-subduction"
import { MessageChannelNetworkAdapter } from "@automerge/automerge-repo-subduction-network-messagechannel"
import { addItem, archivedItems, moveItem, rename, setArchived, setDone, visibleItems, type ListDoc } from "@hutbook/core"
import * as fc from "fast-check"
import { describe, expect, it } from "vitest"
import { openSharedList } from "./sharedList.js"

// The same promise as the core property test, through the real sync path:
// three Subduction repos edit offline, then connect in a random order and
// shape (sometimes a chain, so the middle device has to pass changes on).
// Fewer runs, because each one starts three real repos.

type Edit = { device: number; kind: number; pick: number; to: number; text: string; flag: boolean }

const edit = fc.record({
  device: fc.integer({ min: 0, max: 2 }),
  kind: fc.integer({ min: 0, max: 4 }),
  pick: fc.nat({ max: 20 }),
  to: fc.nat({ max: 20 }),
  text: fc.string({ minLength: 1, maxLength: 8 }),
  flag: fc.boolean(),
})

const PAIRS = [
  [0, 1],
  [1, 2],
  [0, 2],
] as const

const links = fc
  .shuffledSubarray([...PAIRS], { minLength: 2, maxLength: 3 })
  // Any two of the three pairs connect all three devices.

async function until(check: () => boolean, ms = 15_000) {
  const end = Date.now() + ms
  while (!check()) {
    if (Date.now() > end) throw new Error("Timed out waiting for the devices to match")
    await new Promise((r) => setTimeout(r, 20))
  }
}

describe("three devices over Subduction", () => {
  it(
    "end up identical after offline edits, whatever order they connect in",
    async () => {
      await fc.assert(
        fc.asyncProperty(fc.array(edit, { maxLength: 25 }), links, async (edits, order) => {
          const devices = await Promise.all(
            [0, 1, 2].map(async () => {
              const backend = new SubductionBackend()
              const repo = new Repo({ backend })
              return { backend, repo, list: await openSharedList(repo) }
            }),
          )
          try {
            const added = new Set<string>()
            let n = 0
            for (const e of edits) {
              const { list } = devices[e.device]!
              const doc = list.doc()
              const all = [...visibleItems(doc), ...archivedItems(doc)]
              if (e.kind === 0 || all.length === 0) {
                const id = `d${e.device}-${n++}`
                added.add(id)
                await list.change(addItem(e.text, id))
                continue
              }
              const id = all[e.pick % all.length]!.id
              if (e.kind === 1) await list.change(setDone(id, e.flag))
              if (e.kind === 2) await list.change(rename(id, e.text))
              if (e.kind === 3) await list.change(moveItem(id, e.to))
              if (e.kind === 4) await list.change(setArchived(id, e.flag))
            }

            for (const [x, y] of order) {
              const { port1, port2 } = new MessageChannel()
              const ax = new MessageChannelNetworkAdapter(port1)
              const ay = new MessageChannelNetworkAdapter(port2)
              devices[x]!.backend.addNetworkAdapter(ax)
              devices[y]!.backend.addNetworkAdapter(ay)
              await Promise.all([ax.connected(), ay.connected()])
            }

            const heads = (i: number) => [...devices[i]!.list.heads()].sort().join()
            await until(() => heads(0) === heads(1) && heads(1) === heads(2))

            const [first, ...rest] = devices.map((d) => d.list.doc())
            for (const doc of rest) {
              expect(visibleItems(doc)).toEqual(visibleItems(first!))
              expect(archivedItems(doc)).toEqual(archivedItems(first!))
            }
            const ids = [...visibleItems(first!), ...archivedItems(first!)].map((i) => i.id)
            expect(new Set(ids)).toEqual(added)
            expect(ids).toHaveLength(added.size)
          } finally {
            await Promise.allSettled(devices.map((d) => d.repo.shutdown()))
          }
        }),
        { numRuns: 12 },
      )
    },
    180_000,
  )
})
