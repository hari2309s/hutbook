import { hrefFor } from "../nav.js"
import { useSetup } from "../platform/setup.js"
import { saveLine, useSaveState } from "../sync/saving.js"
import { backupWhen } from "./format.js"

/**
 * What is stored where, under the trips and in the tablet's side menu: how
 * saving on this device really stands, then the last recovery file. The app
 * only knows that file was passed on, not where it ended up.
 *
 * Its own file, apart from Your trips, so the side menu can show it without
 * loading the trips screen and Automerge into the first script.
 */
export function StoredLine({ className }: { className: string }) {
  const saving = useSaveState()
  const setup = useSetup()
  return (
    <p className={saving.failedAt ? `${className} error-text` : className} role="status">
      {saveLine(saving)}{" "}
      {setup.recoverySavedAt ? (
        `Last recovery file passed on ${backupWhen(setup.recoverySavedAt)}.`
      ) : (
        <>
          No backup yet. <a href={hrefFor("recovery")}>Save a recovery file</a>
        </>
      )}
    </p>
  )
}
