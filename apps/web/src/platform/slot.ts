// A "device slot" lets one browser act as several devices while testing:
// `?device=b` gets its own storage and its own identity. Without it, every tab
// of a browser is the same device (shared storage, shared key), as on a phone.
//
// Test builds only, except `demo`. In the released app any other slot would
// be a second, unlocked device beside the real one, so the app lock (D32)
// could be stepped around. The demo (D46) is the one slot every build has:
// it holds only John's made-up trips, never the visitor's own, which stay in
// the real device's storage and behind its lock.

const PATTERN = /^[a-z0-9-]{1,20}$/

/** The demo's slot: `?device=demo`, opened from the welcome page. */
export const DEMO_SLOT = "demo"

export function deviceSlot(search: string = globalThis.location?.search ?? ""): string | undefined {
  const value = new URLSearchParams(search).get("device")?.toLowerCase()
  if (value === DEMO_SLOT) return DEMO_SLOT
  if (!__DEVICE_SLOTS__) return undefined
  return value && PATTERN.test(value) ? value : undefined
}

/** Whether this is the demo, with John's made-up trips (D46). */
export function isDemo(search?: string): boolean {
  return deviceSlot(search) === DEMO_SLOT
}

/** A storage name for this slot: `base` for the real device, `base-<slot>` otherwise. */
export function slotName(base: string, slot: string | undefined): string {
  return slot ? `${base}-${slot}` : base
}
