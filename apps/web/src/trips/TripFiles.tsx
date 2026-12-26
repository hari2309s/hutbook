import { words } from "../errorWords.js"
import { ALERT, FILE_PICK, HINT, NOTICE, OUTLINE_BUTTON_WIDE, TEXT_BUTTON_LINK } from "../ui/classes.js"
import { TripFileError } from "@hutbook/core"
import { AnimatePresence, motion } from "motion/react"
import { useRef, useState } from "react"
import { appear } from "../motion.js"
import { goToTrip } from "../nav.js"
import type { Device } from "../sync/device.js"
import { describePlanImport, importPlanFile, makePlanFile } from "../sync/planFile.js"
import { sendFile } from "../sync/tripFile.js"
import { makeAllTripsPage, makeTripPage } from "../sync/exportPage.js"
import type { PlanDoc } from "@hutbook/core"
import { deviceWord } from "../deviceWord.js"

// Save or share one trip as a file, and open one. Never claims the file
// arrived: the share sheet can't tell us.

function Messages({ message, error }: { message?: string; error?: string }) {
  return (
    <>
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
    </>
  )
}

export function ShareTrip({ device, tripId, plan }: { device: Device; tripId: string; plan: PlanDoc }) {
  const [message, setMessage] = useState<string>()
  const [error, setError] = useState<string>()
  const send = async () => {
    setError(undefined)
    setMessage(undefined)
    try {
      const file = await makePlanFile(device, tripId)
      const result = await sendFile(file)
      setMessage(
        result === "shared"
          ? "Trip file passed on. Check that it arrived."
          : result === "downloading"
            ? `Saving ${file.name}. Keep it somewhere other than this ${deviceWord()}, or send it on.`
            : "Not sent.",
      )
    } catch (e) {
      setError(`No trip file made: ${words(e)}`)
    }
  }
  const page = async () => {
    setError(undefined)
    setMessage(undefined)
    try {
      const file = makeTripPage(device, plan)
      const result = await sendFile(file)
      setMessage(
        result === "shared" ? "Page passed on. Check that it arrived." : result === "downloading" ? `Saving ${file.name}. It opens in any browser, with no app.` : "Not saved.",
      )
    } catch (e) {
      setError(`No page made: ${words(e)}`)
    }
  }
  return (
    <div className="mt-6">
      <button type="button" className={OUTLINE_BUTTON_WIDE} onClick={() => void send()}>
        Save or share this trip
      </button>
      <p className={HINT}>A trip file is a backup, and a way to give the trip to another phone with no connection.</p>
      <button type="button" className={TEXT_BUTTON_LINK} onClick={() => void page()}>
        Save as a page to read or print
      </button>
      <Messages message={message} error={error} />
    </div>
  )
}

export function OpenTripFile({ device, label = "Open a trip file" }: { device: Device; label?: string }) {
  const input = useRef<HTMLInputElement>(null)
  const [message, setMessage] = useState<string>()
  const [error, setError] = useState<string>()
  const open = async (file: File | undefined) => {
    if (!file) return
    setError(undefined)
    setMessage(undefined)
    try {
      const result = await importPlanFile(device, file)
      if (result.isNew) goToTrip(result.tripId)
      else setMessage(describePlanImport(result))
    } catch (e) {
      setError(e instanceof TripFileError ? `${e.message} Nothing was changed.` : `Not opened: ${words(e)}`)
    } finally {
      if (input.current) input.current.value = ""
    }
  }
  return (
    <>
      <label className={FILE_PICK}>
        {label}
        {/* No `accept` filter: iPhones grey out file types they don't know. */}
        <input ref={input} type="file" onChange={(e) => void open(e.target.files?.[0])} />
      </label>
      <Messages message={message} error={error} />
    </>
  )
}

/** Every trip as one readable page file, to keep or print without the app. */
export function SaveAllTrips({ device }: { device: Device }) {
  const [message, setMessage] = useState<string>()
  const [error, setError] = useState<string>()
  const save = async () => {
    setMessage(undefined)
    setError(undefined)
    try {
      const file = await makeAllTripsPage(device)
      const result = await sendFile(file)
      setMessage(
        result === "shared"
          ? "Page passed on. Check that it arrived."
          : result === "downloading"
            ? `Saving ${file.name}. It opens in any browser, with no app.`
            : "Not saved.",
      )
    } catch (e) {
      setError(`No page made: ${words(e)}`)
    }
  }
  return (
    <>
      <button type="button" className={TEXT_BUTTON_LINK} onClick={() => void save()}>
        Save all trips as a readable page
      </button>
      <Messages message={message} error={error} />
    </>
  )
}
