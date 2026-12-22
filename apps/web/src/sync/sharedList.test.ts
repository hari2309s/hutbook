import { Repo } from "@automerge/automerge-repo"
import { SubductionBackend } from "@automerge/automerge-repo-subduction"
import { MessageChannelNetworkAdapter } from "@automerge/automerge-repo-subduction-network-messagechannel"
import { addItem, visibleItems, type ListDoc } from "@hutbook/core"
import { afterEach, describe, expect, it } from "vitest"
import { openSharedList } from "./sharedList.js"

const repos: Repo<any>[] = []
afterEach(async () => {
  await Promise.allSettled(repos.splice(0).map((r) => r.shutdown()))
})

function device() {
  const backend = new SubductionBackend()
  const repo = new Repo({ backend })
  repos.push(repo)
  return { backend, repo }
}

function texts(doc: ListDoc) {
  return visibleItems(doc).map((i) => i.text).sort()
}

async function until(check: () => boolean, ms = 10_000) {
  const end = Date.now() + ms
  while (!check()) {
    if (Date.now() > end) throw new Error("Timed out waiting for sync")
    await new Promise((r) => setTimeout(r, 25))
  }
}

describe("shared list over Subduction", () => {
  it("is the same document on two devices that never met", async () => {
    const a = device()
    const b = device()
    const listA = await openSharedList(a.repo)
    const listB = await openSharedList(b.repo)
    expect(listA.documentId).toBe(listB.documentId)
  })

  it("opening it again changes nothing", async () => {
    const a = device()
    const list = await openSharedList(a.repo)
    await list.change(addItem("Tent", "t1"))
    const heads = list.heads()
    const again = await openSharedList(a.repo)
    expect(again.heads()).toEqual(heads)
    expect(texts(again.doc())).toEqual(["Tent"])
  })

  it("syncs offline edits both ways once connected", async () => {
    const a = device()
    const b = device()
    const listA = await openSharedList(a.repo)
    const listB = await openSharedList(b.repo)
    await listA.change(addItem("Tent", "a1"))
    await listB.change(addItem("Stove", "b1"))

    const { port1, port2 } = new MessageChannel()
    const adapterA = new MessageChannelNetworkAdapter(port1)
    const adapterB = new MessageChannelNetworkAdapter(port2)
    a.backend.addNetworkAdapter(adapterA)
    b.backend.addNetworkAdapter(adapterB)
    await Promise.all([adapterA.connected(), adapterB.connected()])

    await until(() => texts(listA.doc()).length === 2 && texts(listB.doc()).length === 2)
    expect(texts(listA.doc())).toEqual(["Stove", "Tent"])
    expect(texts(listB.doc())).toEqual(["Stove", "Tent"])

    // A live edit after connecting also arrives.
    await listB.change(addItem("Map", "b2"))
    await until(() => texts(listA.doc()).includes("Map"))
  })
})
