import { APP_NAME, archivedTrips, exportPage, myTrips, type PlanDoc } from "@hutbook/core"
import type { Device } from "./device.js"
import { openPlan } from "./trips.js"

// Trips as a plain web page (decision D12): readable and printable anywhere,
// with no app. A copy: nothing in it goes back into the app.

/** One trip, opened in a new tab for reading or printing. Must run inside the tap. */
export function openTripPage(device: Device, plan: PlanDoc): void {
  const html = exportPage([{ plan }], { exportedAt: new Date().toISOString(), me: device.identity.deviceId })
  const url = URL.createObjectURL(new Blob([html], { type: "text/html" }))
  window.open(url, "_blank", "noopener")
  // Long enough for the tab to load it.
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

/** Every trip on this phone, archived ones last, as one page file. */
export async function makeAllTripsPage(device: Device, now = new Date()): Promise<File> {
  const personal = device.personal.doc()
  const refs = [...myTrips(personal).map((t) => ({ id: t.id, archived: false })), ...archivedTrips(personal).map((t) => ({ id: t.id, archived: true }))]
  const trips: { plan: PlanDoc; archived: boolean }[] = []
  for (const r of refs) {
    try {
      trips.push({ plan: (await openPlan(device, r.id)).doc() as PlanDoc, archived: r.archived })
    } catch {
      // Listed but not on this phone: nothing to write.
    }
  }
  const html = exportPage(trips, { exportedAt: now.toISOString(), me: device.identity.deviceId })
  return new File([html], `${APP_NAME.toLowerCase()}-trips-${now.toISOString().slice(0, 10)}.html`, { type: "text/html" })
}

/** One trip's days and places as a page file, for someone who only looks (design 09). */
export function makeLookPage(plan: PlanDoc, now = new Date()): File {
  const html = exportPage([{ plan }], { exportedAt: now.toISOString(), me: "", lookOnly: true })
  const slug = (plan.name || "trip").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "trip"
  return new File([html], `${slug}-${now.toISOString().slice(0, 10)}.html`, { type: "text/html" })
}
