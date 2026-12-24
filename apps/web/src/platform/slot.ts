// A "device slot" lets one browser act as several devices while testing:
// `?device=b` gets its own storage and its own identity. Without it, every tab
// of a browser is the same device (shared storage, shared key), as on a phone.
//
// Test builds only. In the released app a slot would be a second, unlocked
// device beside the real one, so the app lock (D32) could be stepped around.

const PATTERN = /^[a-z0-9-]{1,20}$/

export function deviceSlot(search: string = globalThis.location?.search ?? ""): string | undefined {
  if (!__DEVICE_SLOTS__) return undefined
  const value = new URLSearchParams(search).get("device")?.toLowerCase()
  return value && PATTERN.test(value) ? value : undefined
}

/** A storage name for this slot: `base` for the real device, `base-<slot>` otherwise. */
export function slotName(base: string, slot: string | undefined): string {
  return slot ? `${base}-${slot}` : base
}
