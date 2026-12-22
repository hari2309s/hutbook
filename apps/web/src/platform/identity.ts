import { createMemorySigner } from "@automerge/subduction/slim"
import type { Identity } from "@hutbook/core"
import { KeyStore } from "./keyStore.js"
import { slotName } from "./slot.js"

// Decision D1: the device key is a 32-byte Ed25519 seed kept in IndexedDB,
// so a recovery file can carry it later. Never log it.

type StoredDevice = {
  seed: Uint8Array
  createdAt: string
}

const DEVICE_KEY = "device"
const NAME_KEY = "displayName"

function hex(bytes: Uint8Array): string {
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("")
}

/**
 * Loads this device's identity, creating it on first open. Needs the
 * Subduction WASM to be initialised first (importing the backend does that).
 */
export async function loadIdentity(slot: string | undefined): Promise<Identity> {
  const store = new KeyStore(slotName("hutbook-device", slot))
  const device = await store.getOrCreate<StoredDevice>(DEVICE_KEY, () => ({
    seed: crypto.getRandomValues(new Uint8Array(32)),
    createdAt: new Date().toISOString(),
  }))
  if (!(device.seed instanceof Uint8Array) || device.seed.length !== 32) {
    throw new Error("This device's key is damaged")
  }
  const signer = createMemorySigner(device.seed)
  let displayName = (await store.get<string>(NAME_KEY)) ?? ""

  return {
    deviceId: hex(signer.verifyingKey()),
    signer,
    get displayName() {
      return displayName
    },
    async setDisplayName(name: string) {
      await store.set(NAME_KEY, name)
      displayName = name
    },
  }
}

// ---------------------------------------------------------------- recovery
// Decision 10: the key travels in a recovery file. These are the only places
// the seed leaves or enters this store. Never log it.

/** This device's key seed, for a recovery file. */
export async function readSeed(slot: string | undefined): Promise<Uint8Array> {
  const device = await new KeyStore(slotName("hutbook-device", slot)).get<StoredDevice>(DEVICE_KEY)
  if (!device || !(device.seed instanceof Uint8Array) || device.seed.length !== 32) throw new Error("This device's key is missing")
  return device.seed
}

/** Makes this device carry on as the one that saved a recovery file. Takes effect on the next open. */
export async function replaceSeed(slot: string | undefined, seed: Uint8Array): Promise<void> {
  if (seed.length !== 32) throw new Error("The key must be 32 bytes")
  await new KeyStore(slotName("hutbook-device", slot)).set(DEVICE_KEY, {
    seed: new Uint8Array(seed),
    createdAt: new Date().toISOString(),
  } satisfies StoredDevice)
}
