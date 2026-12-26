import { isRemoved } from "@hutbook/core"
import { HINT, OUTLINE_BUTTON, ROW_NAME, ROW_SUB } from "./ui/classes.js"
import { mayShare } from "./sync/access.js"
import { useDevice, type Device } from "./sync/device.js"
import { offerTrip, useGiven } from "./sync/offers.js"
import { usePeerStatus } from "./sync/peerStatus.js"
import { useMyTrips } from "./sync/trips.js"

// While two phones are linked (design 55): linking shares no trips by
// itself (D36). Here this phone picks which trips the other phone gets.

/** `peer`: the key of the phone on the other end, as the link checked it. */
export function ShareTrips({ peer }: { peer: string | undefined }) {
  const opening = useDevice()
  const name = usePeerStatus()[peer ?? ""]?.name.trim() ?? ""
  if (opening.state !== "open" || !peer) return null
  return <TripsToShare device={opening.value} peer={peer} name={name} />
}

function TripsToShare({ device, peer, name }: { device: Device; peer: string; name: string }) {
  const trips = useMyTrips(device)
  const given = useGiven()
  if (trips.state !== "open") return null
  const them = name || "the other phone"
  const rows = trips.value.filter((t) => !isRemoved(t.plan, peer))
  if (rows.length === 0) return null
  return (
    <>
      <h2 className="sync-heading">Give a trip to {them}</h2>
      <p className={HINT}>Linking shares no trips by itself. Give {them} the ones they plan with you. They can change them too.</p>
      <ul className="syncing-list" aria-label="Trips to give">
        {rows.map(({ id, plan }) => {
          const tripName = plan.name || "A trip"
          const shares = mayShare(id, peer)
          return (
            <li key={id}>
              <span>
                <span className={ROW_NAME}>{tripName}</span>
                <span className={ROW_SUB}>
                  {given(id, peer)
                    ? "Given. It comes over while both stay open."
                    : shares
                      ? `Syncs with ${them}`
                      : `Not shared with ${them}`}
                </span>
              </span>
              {!shares && (
                <button type="button" className={OUTLINE_BUTTON} aria-label={`Give ${tripName}`} onClick={() => offerTrip(device, id, peer)}>
                  Give
                </button>
              )}
            </li>
          )
        })}
      </ul>
    </>
  )
}
