import { itemFiles, setFileArchived, type Attachment, type PlanDoc, type PlanItem } from "@hutbook/core"
import { ALERT, ARCHIVED, BUTTON, EMPTY, ERROR_TEXT, FACTS, HINT, OUTLINE_BUTTON, PLAIN_LIST, STACK, TEXT_BUTTON_LINK } from "../ui/classes.js"
import type { TripHandle } from "../sync/trips.js"
import { motion } from "motion/react"
import { useState } from "react"
import { appear } from "../motion.js"
import type { Device } from "../sync/device.js"
import { useStoredFile } from "../sync/tickets.js"
import { changePlan, useDoc, usePlan } from "../sync/trips.js"
import { keep } from "../sync/saving.js"
import { formatDay, planClock, planWhen } from "./format.js"
import { Headline } from "../Headline.js"
import { deviceWord } from "../deviceWord.js"

// Design 27-Ticket: a saved ticket, readable with no signal. Every fact says
// where it came from. The app never reads codes out of a PDF, so it shows
// the original: a photo in the page, a PDF in the phone's own viewer.

export function TicketView({ device, tripId, itemId }: { device: Device; tripId: string; itemId: string }) {
  const opening = usePlan(device, tripId)
  if (opening.state === "opening") return null
  if (opening.state === "failed") return <p className={ALERT}>{opening.error}</p>
  return <TicketBody device={device} handle={opening.value} itemId={itemId} />
}

function TicketBody({ device, handle, itemId }: { device: Device; handle: TripHandle; itemId: string }) {
  const plan = useDoc<PlanDoc>(handle)
  const [error, setError] = useState("")
  if (!plan) return null
  const archive = (fileId: string, archived: boolean) => {
    setError("")
    void keep(changePlan(handle, setFileArchived(itemId, fileId, archived)), setError)
  }
  const item = plan.items[itemId]
  if (!item) return <p className={ALERT}>This ticket isn’t in the trip.</p>
  const files = itemFiles(item)
  const archived = Object.values(item.files ?? {}).filter((f) => f.archived)
  const me = device.identity.deviceId

  return (
    <section aria-label="Ticket" className="ticket-view">
      <Headline text={item.text || "Ticket"} />
      <p className="mt-1 text-15 leading-[1.35]">
        {item.slot.day ? formatDay(item.slot.day) : "Not on a day yet"}
        {item.time ? `, ${planClock(item.time.local)}` : ""}
      </p>
      {files.length === 0 && <p className={EMPTY}>No ticket saved on this item.</p>}
      {files.map((f) => (
        <TicketFile key={f.id} device={device} plan={plan} item={item} file={f} me={me} onArchive={() => archive(f.id, true)} />
      ))}
      {error && (
        <p className={ERROR_TEXT} role="alert">
          {error}
        </p>
      )}
      {archived.length > 0 && (
        <details className={ARCHIVED}>
          <summary>Archived files ({archived.length})</summary>
          <ul className={PLAIN_LIST}>
            {archived.map((f) => (
              <li key={f.id} className="archived-row">
                <span>{f.name}</span>
                <button type="button" className={OUTLINE_BUTTON} onClick={() => archive(f.id, false)}>
                  Bring back
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  )
}

function from(file: Attachment): string {
  if (file.type === "application/pdf") return "from a PDF"
  if (file.type.startsWith("image/")) return "from a photo"
  return "from a file"
}

function TicketFile({
  device,
  plan,
  item,
  file,
  me,
  onArchive,
}: {
  device: Device
  plan: PlanDoc
  item: PlanItem
  file: Attachment
  me: string
  onArchive: () => void
}) {
  const stored = useStoredFile(device, file.id)
  const [big, setBig] = useState(false)
  const who = file.by === me ? "You" : plan.members[file.by]?.name || "Someone"
  const isImage = file.type.startsWith("image/")

  return (
    <motion.div className="mt-4" {...appear}>
      {stored.state === "here" && isImage && (
        // Bigger: as wide as the screen and as tall as it needs, on white, for a scanner.
        <button
          type="button"
          className={`ticket-image w-full p-3 bg-light ${big ? "fixed inset-0 z-10 flex items-center justify-center border-0 rounded-none cursor-zoom-out" : "block border border-line rounded cursor-zoom-in"}`}
          onClick={() => setBig(!big)}
          aria-label={big ? "Make the code smaller" : "Make the code bigger"}
        >
          <img className={`block w-full object-contain ${big ? "max-h-full" : "max-h-[260px]"}`} src={stored.url} alt={`Ticket: ${file.name}`} />
        </button>
      )}

      <dl className={FACTS}>
        <div>
          <dt>Planned</dt>
          <dd>{item.time ? `${planWhen(item.time.local)} (${item.time.tz.replaceAll("_", " ")})` : "No time set"}</dd>
        </div>
        <div>
          <dt>Checked</dt>
          <dd>
            {item.time?.checkedAt
              ? new Date(item.time.checkedAt).toLocaleString()
              : "Not since it was added. Look again before you leave."}
          </dd>
        </div>
        <div>
          <dt>Added by</dt>
          <dd>
            {who}, {from(file)}, {new Date(file.addedAt).toLocaleDateString()}
          </dd>
        </div>
        <div>
          <dt>On this {deviceWord()}</dt>
          <dd>
            {stored.state === "looking"
              ? "Looking…"
              : stored.state === "here"
                ? "Yes. It opens with no internet."
                : `No. It was saved on ${who === "You" ? "another of your phones" : `${who}’s phone`}. Ask for it to be sent.`}
          </dd>
        </div>
      </dl>

      <div className={STACK}>
        {stored.state === "here" && isImage && (
          <button type="button" className={BUTTON} onClick={() => setBig(!big)}>
            {big ? "Make the code smaller" : "Make the code bigger"}
          </button>
        )}
        {stored.state === "here" && (
          <a className={isImage ? TEXT_BUTTON_LINK : BUTTON} href={stored.url} target="_blank" rel="noopener" download={isImage ? undefined : file.name}>
            {file.type === "application/pdf" ? "Open the original PDF" : "Open the original file"}
          </a>
        )}
        <button type="button" className={TEXT_BUTTON_LINK} onClick={onArchive}>
          Archive this file
        </button>
      </div>
      <p className={HINT}>Times are your plan, not a live timetable.</p>
    </motion.div>
  )
}
