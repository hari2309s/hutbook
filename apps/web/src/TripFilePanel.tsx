import { words } from "./errorWords.js"
import { ALERT, BUTTON, FILE_PICK, HINT, NOTICE, STACK, SUBTITLE } from "./ui/classes.js"
import { TripFileError } from "@hutbook/core"
import { AnimatePresence, motion } from "motion/react"
import { useRef, useState } from "react"
import { appear } from "./motion.js"
import { getDevice } from "./sync/device.js"
import { importTripFile, makeTripFile, sendFile, type ImportResult } from "./sync/tripFile.js"

// When no connection can be made: send the list as a file by AirDrop, Nearby
// Share, a message or a memory card. Opening one merges and never replaces.

export function TripFilePanel() {
  const input = useRef<HTMLInputElement>(null)
  const [message, setMessage] = useState<string>()
  const [error, setError] = useState<string>()

  const send = async () => {
    setError(undefined)
    setMessage(undefined)
    try {
      const device = await getDevice()
      const file = await makeTripFile(device, device.identity.displayName)
      const result = await sendFile(file)
      // We can't know the file arrived, so don't say it did.
      setMessage(
        result === "shared"
          ? "Trip file passed on. Check that it arrived on the other phone."
          : result === "downloading"
            ? `Saving ${file.name}. Send it to the other phone.`
            : "Not sent.",
      )
    } catch (e) {
      setError(`No trip file made: ${words(e)}`)
    }
  }

  const open = async (file: File | undefined) => {
    if (!file) return
    setError(undefined)
    setMessage(undefined)
    try {
      const result = await importTripFile(await getDevice(), file)
      setMessage(describe(result))
    } catch (e) {
      setError(e instanceof TripFileError ? `${e.message} Nothing was changed.` : `Not opened: ${words(e)}`)
    } finally {
      if (input.current) input.current.value = ""
    }
  }

  return (
    <section aria-label="Trip file">
      <p className={SUBTITLE}>For when the phones can't connect. Send it by AirDrop, Nearby Share or a message.</p>
      <div className={STACK}>
        <button className={BUTTON} onClick={() => void send()}>
          Save or share trip file
        </button>
        <label className={FILE_PICK}>
          Open a trip file
          {/* No `accept` filter: iPhones grey out file types they don't know. */}
          <input ref={input} type="file" onChange={(e) => void open(e.target.files?.[0])} />
        </label>
      </div>
      <p className={HINT}>Opening a trip file adds its changes and never removes yours. Opening the same file twice changes nothing.</p>
      {/* Always here, so a screen reader hears each message. */}
      <div role="status" aria-label="Trip file status">
        <AnimatePresence mode="wait">
          {message && (
            <motion.p key={message} className={NOTICE} {...appear}>
              {message}
            </motion.p>
          )}
        </AnimatePresence>
      </div>
      <AnimatePresence>
        {error && (
          <motion.p role="alert" className={ALERT} {...appear}>
            {error}
          </motion.p>
        )}
      </AnimatePresence>
    </section>
  )
}

function describe(r: ImportResult): string {
  const who = r.from ? ` from ${r.from}` : ""
  if (r.nothingNew) return `Nothing new in this trip file${who}. Your list already has all of it.`
  const parts = [
    r.newItems ? `${r.newItems} new ${r.newItems === 1 ? "item" : "items"}` : "",
    r.changedItems ? `${r.changedItems} ${r.changedItems === 1 ? "item" : "items"} updated` : "",
  ].filter(Boolean)
  return `Added the trip file${who}: ${parts.join(", ") || "changes merged"}. Nothing was overwritten.`
}
