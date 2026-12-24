// "Delete everything on this phone" (design 31, D31). Removes the trips,
// the device key and every setting kept here. The app itself stays, so it
// still opens offline afterwards, as a new phone would.

import { slotName } from "./slot.js"
import { forgetTrack } from "./track.js"
import { localStore, sessionStore } from "./local.js"

const STORES = ["hutbook-documents", "hutbook-tracks", "hutbook-maps", "hutbook-map-jobs", "hutbook-files", "hutbook-device"]

export async function deleteEverything(slot: string | undefined): Promise<void> {
  // Every database this site keeps, where the browser can list them; else the ones the app makes.
  const listed = (await indexedDB.databases?.())?.map((d) => d.name).filter((n): n is string => !!n)
  const names = listed && listed.length > 0 ? listed : STORES.map((n) => slotName(n, slot))
  await Promise.all(
    names.map(
      (name) =>
        new Promise<void>((resolve, reject) => {
          const r = indexedDB.deleteDatabase(name)
          r.onsuccess = () => resolve()
          r.onerror = () => reject(r.error ?? new Error(`Couldn’t delete ${name}`))
          // Another tab still has it open: it goes once that tab closes.
          r.onblocked = () => resolve()
        }),
    ),
  )
  // The recorded track waits in memory between writes: drop it too, or it
  // would be written back as the page closes.
  forgetTrack()
  localStore.clear()
  sessionStore.clear()
}
