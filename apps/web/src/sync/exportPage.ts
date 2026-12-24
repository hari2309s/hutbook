import { APP_NAME, archivedTrips, exportPage, myTrips, type PlanDoc } from "@hutbook/core"
import type { Device } from "./device.js"
import { openPlan, planReadable } from "./trips.js"

// Trips as a plain web page (decision D12): readable and printable anywhere,
// with no app. A copy: nothing in it goes back into the app.
//
// Pages are always handed over as files (share sheet or download), never
// opened in a tab of the app. A page opened from a blob: link would run
// with the app's own address, next to its keys and trips, and a trip can
// come from someone else. Opened from Files or Downloads it has none.

/** One trip as a page file, for reading or printing. */
export function makeTripPage(device: Device, plan: PlanDoc, now = new Date()): File {
  const html = exportPage([{ plan }], { exportedAt: now.toISOString(), me: device.identity.deviceId })
  return new File([html], `${slugOf(plan)}-${now.toISOString().slice(0, 10)}.html`, { type: "text/html" })
}

const slugOf = (plan: PlanDoc) => (plan.name || "trip").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "trip"

/** Every trip on this phone, archived ones last, as one page file. */
export async function makeAllTripsPage(device: Device, now = new Date()): Promise<File> {
  const personal = device.personal.doc()
  const refs = [...myTrips(personal).map((t) => ({ id: t.id, archived: false })), ...archivedTrips(personal).map((t) => ({ id: t.id, archived: true }))]
  const trips: { plan: PlanDoc; archived: boolean }[] = []
  for (const r of refs) {
    try {
      const plan = (await openPlan(device, r.id)).doc()
      // A trip that fails the load check isn't written: the page would show
      // it wrong or break. Your trips says how many can't be read.
      if (planReadable(plan)) trips.push({ plan, archived: r.archived })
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
  return new File([html], `${slugOf(plan)}-${now.toISOString().slice(0, 10)}.html`, { type: "text/html" })
}
