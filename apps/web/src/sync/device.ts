import { Repo } from "@automerge/automerge-repo"
import { SubductionBackend } from "@automerge/automerge-repo-subduction"
import {
  addItem,
  archivedItems,
  moveItem,
  rename,
  setArchived,
  setDone,
  versionLabel,
  visibleItems,
  type ListDoc,
  type ListItem,
} from "@hutbook/core"
import { DataChannelNetworkAdapter } from "@hutbook/webrtc"
import { useEffect, useState } from "react"
import { openSharedList } from "./sharedList.js"

// For this step every tab is its own device with in-memory storage and an
// in-memory identity, so two tabs of one browser behave like two phones.
// IndexedDB storage and a persistent identity come next.

async function openDevice() {
  const backend = new SubductionBackend()
  const repo = new Repo({ backend })
  const list = await openSharedList(repo)
  return { backend, repo, list }
}

export type Device = Awaited<ReturnType<typeof openDevice>>

let device: Promise<Device> | undefined
export function getDevice(): Promise<Device> {
  device ??= openDevice()
  return device
}

/** Hands an open data channel to the sync backend. */
export async function syncOver(channel: RTCDataChannel): Promise<DataChannelNetworkAdapter> {
  const { backend } = await getDevice()
  const adapter = new DataChannelNetworkAdapter(channel)
  backend.addNetworkAdapter(adapter)
  return adapter
}

export type ListState = {
  items: ListItem[]
  archived: ListItem[]
  version: string
  add(text: string): Promise<void>
  toggle(id: string, done: boolean): Promise<void>
  rename(id: string, text: string): Promise<void>
  move(id: string, toIndex: number): Promise<void>
  archive(id: string): Promise<void>
  restore(id: string): Promise<void>
}

export function useSharedList(): ListState | undefined {
  const [snapshot, setSnapshot] = useState<{ doc: ListDoc; version: string; device: Device }>()

  useEffect(() => {
    let off = () => {}
    let cancelled = false
    void getDevice().then((d) => {
      if (cancelled) return
      const update = () => setSnapshot({ doc: d.list.doc(), version: versionLabel(d.list.heads()), device: d })
      update()
      d.list.on("change", update)
      off = () => d.list.off("change", update)
    })
    return () => {
      cancelled = true
      off()
    }
  }, [])

  if (!snapshot) return undefined
  const { list } = snapshot.device
  return {
    items: visibleItems(snapshot.doc),
    archived: archivedItems(snapshot.doc),
    version: snapshot.version,
    add: (text) => list.change(addItem(text, crypto.randomUUID())),
    toggle: (id, done) => list.change(setDone(id, done)),
    rename: (id, text) => list.change(rename(id, text)),
    move: (id, toIndex) => list.change(moveItem(id, toIndex)),
    archive: (id) => list.change(setArchived(id, true)),
    restore: (id) => list.change(setArchived(id, false)),
  }
}
