import { AnimatePresence, LayoutGroup, motion, type Transition } from "motion/react"
import { useEffect } from "react"
import { appear, quick } from "./motion.js"
import { hrefFor, saveMapHref, tripHref, useRoute, type Route } from "./nav.js"
import { deviceSlot } from "./platform/slot.js"
import { jobActions, useJobsSummary, type JobSnapshot, type JobsSummary } from "./maps/jobs/state.js"
import { endingWords, isWarning, lineAction, lineWords, nextWords, seeLabel } from "./maps/jobs/words.js"

// Map downloads in the app frame (D37, plan sections 3.1 and 6): a quiet
// progress line, and a notice when a download ends. On a phone or a tablet
// standing up, both float above the bottom menu. On a tablet lying down the
// line sits in the side menu instead (`DownloadLine`), and the notices float
// at the bottom of the page.
//
// - The line isn't announced: it would speak every percent. Its link's name
//   says what it is about.
// - Endings are announced politely, through one status region that is
//   always here; only what's inside it changes. Focus never moves, and no
//   timer hides a notice: it stays until OK, or until that map is opened.
// - Neither shows in first run, on the emergency screen, or on the job's own
//   screen, which shows everything already. The frame leaves the whole thing
//   out while the app is locked, so no trip name shows there.
//
// Motion: in and out with `appear`, the stack closing up smoothly when one
// goes, words cross-fading when the state changes, and the bar gliding
// between whole percents. All of it follows "reduce motion" (MotionConfig
// in main.tsx), and none of it runs on a timer: each change of state moves it.

/** The bar moves on whole percents; this eases it from one to the next. */
const glide: Transition = { duration: 0.7, ease: [0.2, 0, 0, 1] }

/** New words fade in over the old, without a jump. */
const swap = { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: quick }

/** The screen that already shows this job in full. */
function onOwnScreen(job: JobSnapshot, route: Route): boolean {
  return job.kind === "trip" ? route.screen === "savemap" && route.tripId === job.tripId : route.screen === "maps"
}

/** Where "See it" goes: the save-map screen, or Offline maps. */
function seeHref(job: JobSnapshot): string {
  return job.kind === "trip" && job.tripId ? saveMapHref(job.tripId) : hrefFor("maps")
}

/** Where "Open it" goes: the trip with its map, or Offline maps. */
function openHref(job: JobSnapshot): string {
  return job.kind === "trip" && job.tripId ? tripHref(job.tripId) : hrefFor("maps")
}

/** The notices, for the app frame. Leave it out while the app is locked. */
export function DownloadNotice({ firstRun }: { firstRun: boolean }) {
  const route = useRoute()
  const slot = deviceSlot()
  const summary = useJobsSummary(slot)
  const hidden = firstRun || route.screen === "emergency"
  const { screen, tripId } = route

  // Opening the map counts as seeing how it ended.
  useEffect(() => {
    for (const job of summary.endings) if (onOwnScreen(job, { screen, tripId })) jobActions(slot).seen(job.id)
  }, [summary.endings, screen, tripId, slot])

  const current = !hidden && summary.current && !onOwnScreen(summary.current, route) ? summary.current : undefined
  const ending = hidden ? undefined : summary.endings.find((j) => !onOwnScreen(j, route))

  return (
    <div className="download-notices">
      <LayoutGroup>
        {/* Always here, so a screen reader hears each ending arrive. */}
        <div className="download-endings" role="status">
          <AnimatePresence mode="popLayout">
            {ending && (
              <motion.div key={`${ending.id}:${ending.endedAt ?? ""}`} layout="position" className={`download-ending frame-notice${isWarning(ending) ? " warn" : ""}`} {...appear}>
                <p className="download-words">{endingWords(ending)}</p>
                <Buttons job={ending} slot={slot} />
              </motion.div>
            )}
          </AnimatePresence>
        </div>
        <AnimatePresence mode="popLayout">
          {current && (
            <motion.div key="line" layout="position" className="download-line frame-notice" {...appear}>
              <Line job={current} summary={summary} slot={slot} />
            </motion.div>
          )}
        </AnimatePresence>
      </LayoutGroup>
    </div>
  )
}

/** The progress line alone, for the tablet's side menu, above what is stored where. */
export function DownloadLine() {
  const route = useRoute()
  const slot = deviceSlot()
  const summary = useJobsSummary(slot)
  const current = route.screen !== "emergency" && summary.current && !onOwnScreen(summary.current, route) ? summary.current : undefined
  return (
    <AnimatePresence>
      {current && (
        <motion.div key="line" className="download-line side" {...appear}>
          <Line job={current} summary={summary} slot={slot} />
        </motion.div>
      )}
    </AnimatePresence>
  )
}

function Line({ job, summary, slot }: { job: JobSnapshot; summary: JobsSummary; slot: string | undefined }) {
  const words = lineWords(job) + (summary.next ? ` ${nextWords(summary.next)}` : "")
  const moving = job.state === "running" || job.state === "checking"
  const bar = summary.percent !== undefined && job.state !== "queued" && job.state !== "preparing"
  return (
    <>
      <div className="download-row">
        <p className="download-words">
          {/* Counts change in place; the words cross-fade only when the state does. */}
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.span key={`${job.id}:${job.state}:${job.reason ?? ""}:${summary.next?.id ?? ""}`} className="download-text-swap" {...swap}>
              {words}
            </motion.span>
          </AnimatePresence>
        </p>
        {lineAction(job) === "carryOn" ? (
          <button type="button" className="outline-button download-act" onClick={() => jobActions(slot).carryOn(job.id)}>
            Carry on
          </button>
        ) : (
          <a className="outline-button download-act" href={seeHref(job)} aria-label={seeLabel(job)}>
            See it
          </a>
        )}
      </div>
      {bar && (
        <span className={`download-bar${moving ? "" : " still"}`} aria-hidden="true">
          {/* Saving and checking each fill the bar once: a new phase starts where it is, without sliding back. */}
          <motion.span key={job.state === "checking" ? "check" : "save"} className="download-fill" initial={false} animate={{ scaleX: (summary.percent ?? 0) / 100 }} transition={glide} />
        </span>
      )}
    </>
  )
}

function Buttons({ job, slot }: { job: JobSnapshot; slot: string | undefined }) {
  const seen = () => jobActions(slot).seen(job.id)
  return (
    <div className="download-buttons">
      {job.state === "failed" && (
        <>
          <button type="button" className="outline-button download-act" onClick={() => jobActions(slot).carryOn(job.id)}>
            Try again
          </button>
          <a className="outline-button download-act" href={seeHref(job)} aria-label={seeLabel(job)} onClick={seen}>
            See it
          </a>
        </>
      )}
      {job.state === "full" && (
        <a className="outline-button download-act" href={hrefFor("maps")} onClick={seen}>
          See space
        </a>
      )}
      {job.state === "damaged" && (
        <a className="outline-button download-act" href={seeHref(job)} onClick={seen}>
          Fix it
        </a>
      )}
      {job.state === "done" && (
        <>
          <a className="outline-button download-act" href={openHref(job)} onClick={seen}>
            Open it
          </a>
          <button type="button" className="outline-button download-act" onClick={seen}>
            OK
          </button>
        </>
      )}
    </div>
  )
}
