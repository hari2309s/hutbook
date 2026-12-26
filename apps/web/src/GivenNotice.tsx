import type { PlanDoc } from "@hutbook/core"
import { NOTICE, OUTLINE_BUTTON } from "./ui/classes.js"
import { useEffect, useState } from "react"
import { useArrivals } from "./sync/arrivals.js"
import { useAttempts } from "./sync/attempts.js"
import type { Device } from "./sync/device.js"
import { dismissReceived, useReceived } from "./sync/offers.js"
import { usePeerStatus } from "./sync/peerStatus.js"
import { openPlan, planReadable, useDoc, type TripHandle } from "./sync/trips.js"

// A trip handed to this phone is taken without asking (D36). This says so:
// "Sam gave you Lofoten." It shows only once the trip is on this phone and
// readable, never while it is still on its way (rule 2), and stays until OK.
// It looks again for the trip only when something arrives or the link
// changes, never on a timer (rule 6).

export function GivenNotices({ device }: { device: Device }) {
  const received = useReceived()
  // Always here, so a screen reader hears each notice arrive.
  return (
    // Above the update notice. The room below each screen is measured with
    // the other notices (`--notice-room`, App.tsx).
    <div className="flex flex-col gap-2" role="status">
      {received.map((r) => (
        <GivenNotice key={r.trip} device={device} trip={r.trip} from={r.from} />
      ))}
    </div>
  )
}

function GivenNotice({ device, trip, from }: { device: Device; trip: string; from: string }) {
  const arrived = useArrivals()?.count ?? 0
  const link = useAttempts().at(-1)?.status
  const peers = usePeerStatus()
  const [handle, setHandle] = useState<TripHandle>()
  useEffect(() => {
    if (handle) return
    let stale = false
    openPlan(device, trip).then(
      (h) => !stale && setHandle(h),
      () => undefined,
    )
    return () => {
      stale = true
    }
  }, [device, trip, arrived, link, handle])
  const plan = useDoc<PlanDoc>(handle)
  if (!plan || !planReadable(plan)) return null
  const giver = plan.members?.[from]?.name?.trim() || peers[from]?.name.trim() || "A linked phone"
  return (
    <p className={`${NOTICE} banner floating`}>
      <span>
        {giver} gave you {plan.name || "a trip"}.
      </span>
      <button type="button" className={OUTLINE_BUTTON} onClick={() => dismissReceived(trip)}>
        OK
      </button>
    </p>
  )
}
