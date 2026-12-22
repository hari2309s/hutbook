import { Repo } from "@automerge/automerge-repo"
import { SubductionBackend } from "@automerge/automerge-repo-subduction"
import { TripFileError, addItem, rename, visibleItems } from "@hutbook/core"
import { afterEach, describe, expect, it } from "vitest"
import { openSharedList } from "./sharedList.js"
import { importTripFile, makeTripFile } from "./tripFile.js"

const repos: Repo<any>[] = []
afterEach(async () => {
  await Promise.allSettled(repos.splice(0).map((r) => r.shutdown()))
})

async function device() {
  const repo = new Repo({ backend: new SubductionBackend() })
  repos.push(repo)
  return { repo, list: await openSharedList(repo) }
}

const texts = (d: Awaited<ReturnType<typeof device>>) => visibleItems(d.list.doc()).map((i) => i.text)

describe("trip file between two devices", () => {
  it("merges, keeps both sides' edits, and importing twice changes nothing", async () => {
    const a = await device()
    const b = await device()
    await a.list.change(addItem("Tent", "tent"))
    await a.list.change(addItem("Stove", "stove"))
    await b.list.change(addItem("Map", "map"))

    const file = await makeTripFile(a, "Asha", new Date("2026-12-22T10:05:00Z"))
    expect(file.name).toBe("hutbook-list-20261222-1005.hutbook")

    const first = await importTripFile(b, file)
    expect(first).toMatchObject({ from: "Asha", newItems: 2, changedItems: 0, nothingNew: false })
    expect(texts(b).sort()).toEqual(["Map", "Stove", "Tent"])

    const heads = b.list.heads()
    const second = await importTripFile(b, file)
    expect(second).toMatchObject({ newItems: 0, changedItems: 0, nothingNew: true })
    expect(b.list.heads()).toEqual(heads)
  })

  it("reports a renamed item as changed", async () => {
    const a = await device()
    const b = await device()
    await a.list.change(addItem("Tent", "tent"))
    await importTripFile(b, await makeTripFile(a, ""))
    await a.list.change(rename("tent", "Big tent"))
    const result = await importTripFile(b, await makeTripFile(a, ""))
    expect(result).toMatchObject({ newItems: 0, changedItems: 1 })
    expect(texts(b)).toEqual(["Big tent"])
  })

  it("a damaged file gives a clear error and changes nothing", async () => {
    const a = await device()
    const b = await device()
    await a.list.change(addItem("Tent", "tent"))
    await b.list.change(addItem("Map", "map"))
    const good = new Uint8Array(await (await makeTripFile(a, "")).arrayBuffer())
    const damaged = good.slice()
    damaged[damaged.length - 20]! ^= 0xff

    const heads = b.list.heads()
    await expect(importTripFile(b, new Blob([damaged]))).rejects.toThrow(TripFileError)
    await expect(importTripFile(b, new Blob([damaged]))).rejects.toThrow(/damaged/)
    await expect(importTripFile(b, new Blob([good.slice(0, 50)]))).rejects.toThrow(/damaged/)
    expect(b.list.heads()).toEqual(heads)
    expect(texts(b)).toEqual(["Map"])
  })
})
