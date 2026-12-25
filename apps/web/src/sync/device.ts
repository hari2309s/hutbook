import { Repo } from "@automerge/automerge-repo"
import { SubductionBackend } from "@automerge/automerge-repo-subduction"
import {
  addItem,
  archivedItems,
  moveItem,
  rename,
  setArchived,
  setDone,
  setMemberName,
  versionLabel,
  visibleItems,
  type ListDoc,
  type ListItem,
} from "@hutbook/core"
import { useEffect, useState } from "react"
import { loadIdentity } from "../platform/identity.js"
import { loadSetup } from "../platform/setup.js"
import { DEMO_SLOT, deviceSlot } from "../platform/slot.js"
import { documentStorage, requestPersistence } from "../platform/storage.js"
import { startStatusExchange } from "./peerStatus.js"
import { trackSave } from "./saving.js"
import { openSharedList, SHARED_LIST_ID } from "./sharedList.js"
import { openAllTrips, openPersonal, PERSONAL_ID } from "./trips.js"
import { startAccess, tripSyncPolicy } from "./access.js"
import { startOffers } from "./offers.js"
import { loadSharedWith } from "../platform/sharedWith.js"
import { setAuthor } from "./history.js"
import { webrtcTransport, type Transport } from "./transport.js"
import { words } from "../errorWords.js"

// One device per browser profile (or per `?device=` slot while testing):
// documents in IndexedDB, and a persistent key that is this device's identity.

async function openDevice() {
  const slot = deviceSlot()
  const identity = await loadIdentity(slot)
  // Every change to a trip says which phone made it, for "What changed".
  setAuthor(identity.deviceId)
  // Who may sync what, before anything can connect (D36).
  startAccess({ self: identity.deviceId, personal: PERSONAL_ID, open: [SHARED_LIST_ID], shared: loadSharedWith(slot) })
  const backend = new SubductionBackend({ storage: documentStorage(slot), signer: identity.signer, syncPolicy: tripSyncPolicy })
  const repo = new Repo({ backend })
  const list = await openSharedList(repo)
  const personal = await openPersonal(repo)
  if (identity.displayName) await list.change(setMemberName(identity.deviceId, identity.displayName))
  const persistence = await requestPersistence()
  const setup = await loadSetup(slot)
  // When the app goes to the background (or the page is closing), push any
  // pending writes to storage now. Best effort: the browser may not wait.
  // A failure is tracked, so the screen stops saying "Saved".
  const flush = () => void trackSave(repo.flush()).catch(() => undefined)
  document.addEventListener("visibilitychange", () => document.visibilityState === "hidden" && flush())
  addEventListener("pagehide", flush)
  const device = { slot, identity, backend, repo, list, personal, persistence, firstSetup: setup }
  // The demo fills itself with John's trips the first time it opens (D46).
  // Loaded only here, so its data never reaches anyone else's phone.
  if (slot === DEMO_SLOT) {
    const { seedDemo } = await import("../demo/seed.js")
    await seedDemo(device)
    device.firstSetup = { ...setup, done: true }
  }
  // Your trips, before the opening screen goes: else the first screen
  // showed blank for a moment between it and the trips.
  await openAllTrips(device)
  startStatusExchange(device)
  startOffers(device)
  return device
}

/** Stores the name on this device, then records it in the shared list. */
export async function setDisplayName(name: string): Promise<void> {
  const { identity, list } = await getDevice()
  await identity.setDisplayName(name)
  await list.change(setMemberName(identity.deviceId, name))
}

export type Device = Awaited<ReturnType<typeof openDevice>>

let device: Promise<Device> | undefined
// The device once it has opened, so anything shown later gets it at once and
// never passes through "Opening your trips" again.
let opened: Opening<Device> | undefined
export function getDevice(): Promise<Device> {
  device ??= openDevice().then((value) => {
    opened = { state: "open", value }
    return value
  })
  return device
}

/** How this phone links to another and syncs over the link. */
export const transport: Transport = webrtcTransport(async () => (await getDevice()).backend)

/** Writes every change still waiting to this phone's storage. Rejects if a write fails. */
export function saveNow(device: Device): Promise<void> {
  return device.repo.flush()
}

export type ListState = {
  items: ListItem[]
  archived: ListItem[]
  members: ListDoc["members"]
  version: string
  add(text: string): Promise<void>
  toggle(id: string, done: boolean): Promise<void>
  rename(id: string, text: string): Promise<void>
  move(id: string, toIndex: number): Promise<void>
  archive(id: string): Promise<void>
  restore(id: string): Promise<void>
}

export type Opening<T> = { state: "opening" } | { state: "open"; value: T } | { state: "failed"; error: string }

/**
 * The device, once open. Opening can fail (storage refused, damaged key): say
 * so. "opening" only while this phone's storage opens for the first time.
 */
export function useDevice(): Opening<Device> {
  const [result, setResult] = useState<Opening<Device>>(() => opened ?? { state: "opening" })
  useEffect(() => {
    if (opened) return setResult(opened)
    let cancelled = false
    getDevice().then(
      (value) => !cancelled && setResult({ state: "open", value }),
      (e: unknown) => !cancelled && setResult({ state: "failed", error: words(e) }),
    )
    return () => {
      cancelled = true
    }
  }, [])
  return result
}

export function useSharedList(device: Device): ListState {
  const { list } = device
  const read = () => ({ doc: list.doc(), version: versionLabel(list.heads()) })
  const [snapshot, setSnapshot] = useState(read)

  useEffect(() => {
    const update = () => setSnapshot(read())
    update()
    list.on("change", update)
    return () => {
      list.off("change", update)
    }
  }, [list])

  return {
    items: visibleItems(snapshot.doc),
    archived: archivedItems(snapshot.doc),
    members: snapshot.doc.members,
    version: snapshot.version,
    add: (text) => trackSave(list.change(addItem(text, crypto.randomUUID()))),
    toggle: (id, done) => trackSave(list.change(setDone(id, done))),
    rename: (id, text) => trackSave(list.change(rename(id, text))),
    move: (id, toIndex) => trackSave(list.change(moveItem(id, toIndex))),
    archive: (id) => trackSave(list.change(setArchived(id, true))),
    restore: (id) => trackSave(list.change(setArchived(id, false))),
  }
}
