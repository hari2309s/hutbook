import type { PhotoBook, PlanDoc } from "@hutbook/core"
import { BUTTON, BUTTON_SECONDARY } from "../ui/classes.js"
import { AnimatePresence, motion } from "motion/react"
import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { deviceWord } from "../deviceWord.js"
import { words } from "../errorWords.js"
import { Headline } from "../Headline.js"
import { useLyingDown } from "../lyingDown.js"
import { appear, press } from "../motion.js"
import { navigate, storySaveHref } from "../nav.js"
import { numberWord } from "../photos/photoParts.js"
import { usePhotoBook } from "../platform/photoStore.js"
import type { Device } from "../sync/device.js"
import { useDoc, usePlan } from "../sync/trips.js"
import { bookFile, bookFileName, makeBook, type Book } from "./makeBook.js"

// Designs 83, 84 and 84b (D52): the finished trip's book, read in the app
// before it's saved, then downloaded, shared or printed. The app never says
// the file is saved: only the browser knows when a download has finished.
//
// The pages are shown in a frame that runs no scripts. They are only ever
// handed over as a file, never opened in a tab of the app (see
// sync/exportPage.ts).

/** The book last made, kept while its trip and photos don't change, so the save screen doesn't make it again. */
let made: { tripId: string; key: string; book: Promise<Book> } | undefined

function useBook(device: Device, tripId: string, plan: PlanDoc | undefined, photos: PhotoBook | undefined): { book?: Book; error?: string } {
  const [state, setState] = useState<{ book?: Book; error?: string }>({})
  const key = plan && photos ? JSON.stringify([plan, photos]) : ""
  useEffect(() => {
    if (!plan || !photos) return
    let live = true
    if (!made || made.tripId !== tripId || made.key !== key) {
      const old = made
      made = { tripId, key, book: makeBook(device, tripId, plan, photos) }
      void old?.book.then((b) => b.release(), () => undefined)
    }
    const mine = made
    setState({})
    mine.book.then(
      (book) => live && setState({ book }),
      (e) => {
        if (made === mine) made = undefined
        if (live) setState({ error: `The book couldn’t be made: ${words(e)}` })
      },
    )
    return () => {
      live = false
    }
    // The key stands for the plan and the photos.
  }, [device, tripId, key])
  return state
}

/** The trip, and this phone's own photos for its book (D52). */
function usePlanDoc(device: Device, tripId: string) {
  const opening = usePlan(device, tripId)
  const doc = useDoc<PlanDoc>(opening.state === "open" ? opening.value : undefined)
  const plan = opening.state === "open" ? doc : undefined
  const { book: photos, failed: photosFailed } = usePhotoBook(device.slot, tripId, plan)
  return { plan, photos, failed: opening.state === "failed" ? opening.error : photosFailed }
}

const pagesWord = (n: number) => `${n} ${n === 1 ? "page" : "pages"}`

/**
 * "Two photos aren’t on this phone any more, so the book leaves them out."
 * Each phone keeps its own photos (D52), so a missing one won't arrive later.
 */
const missingLine = (n: number) =>
  n === 0 ? "" : `${n === 1 ? "One photo isn’t" : `${numberWord(n)} photos aren’t`} on this ${deviceWord()} any more, so the book leaves ${n === 1 ? "it" : "them"} out.`

/** Prints a page from a frame that runs no scripts, once its fonts and photos are ready. */
async function printFrame(frame: HTMLIFrameElement): Promise<void> {
  const doc = frame.contentDocument
  const win = frame.contentWindow
  if (!doc || !win) throw new Error("The pages aren’t ready to print.")
  await doc.fonts.ready
  await Promise.all([...doc.images].map((img) => img.decode().catch(() => undefined)))
  win.print()
}

/** Opens the book in a hidden frame and prints it. The frame goes once printing is over. */
async function printBook(html: string): Promise<void> {
  const frame = document.createElement("iframe")
  frame.setAttribute("sandbox", "allow-same-origin allow-modals")
  frame.setAttribute("aria-hidden", "true")
  frame.tabIndex = -1
  frame.style.cssText = "position:fixed;left:-10000px;top:0;width:900px;height:1200px;border:0"
  frame.srcdoc = html
  const loaded = new Promise<void>((resolve) => frame.addEventListener("load", () => resolve(), { once: true }))
  document.body.append(frame)
  await loaded
  frame.contentWindow?.addEventListener("afterprint", () => frame.remove(), { once: true })
  try {
    await printFrame(frame)
  } catch (e) {
    frame.remove()
    throw e
  }
}

// ---------------------------------------------------------------- 83: read it first

export function BookPreview({ device, tripId }: { device: Device; tripId: string }) {
  const { plan, photos, failed } = usePlanDoc(device, tripId)
  const { book, error } = useBook(device, tripId, plan, photos)
  const wide = useLyingDown()
  const frame = useRef<HTMLIFrameElement>(null)
  const [printError, setPrintError] = useState<string>()

  const print = () => {
    setPrintError(undefined)
    if (frame.current) printFrame(frame.current).catch((e) => setPrintError(`Not printed: ${words(e)}`))
  }

  if (failed) return <p className="alert">{failed}</p>
  const missing = book ? missingLine(book.missing) : ""

  const buttons = wide ? (
    <div className="grid gap-2.5">
      <motion.button type="button" className={`${BUTTON} m-0`} disabled={!book} onClick={() => navigate(storySaveHref(tripId))} {...press}>
        Save the book
      </motion.button>
      <motion.button type="button" className={`${BUTTON_SECONDARY} m-0`} disabled={!book} onClick={print} {...press}>
        Print
      </motion.button>
    </div>
  ) : (
    <div className="grid grid-cols-[120px_minmax(0,1fr)] gap-2.5">
      <motion.button type="button" className={`${BUTTON_SECONDARY} m-0`} disabled={!book} onClick={print} {...press}>
        Print
      </motion.button>
      <motion.button type="button" className={`${BUTTON} m-0`} disabled={!book} onClick={() => navigate(storySaveHref(tripId))} {...press}>
        Save the book
      </motion.button>
    </div>
  )

  const notes = (
    <>
      {missing && <p className="m-0 text-15 leading-[1.35] text-muted">{missing}</p>}
      {(error || printError) && (
        <p className="alert m-0" role="alert">
          {error || printError}
        </p>
      )}
    </>
  )

  return (
    <motion.section aria-label="The book, before it’s saved" className="tablet:grid tablet:grid-cols-[minmax(0,340px)_minmax(0,1fr)] tablet:items-start tablet:gap-x-10" {...appear}>
      <div className="tablet:sticky tablet:top-[calc(80px+env(safe-area-inset-top))]">
        {/* On a phone the headline sits beside the back button, as in design 83. */}
        <Headline text="Read it|first" className="story-headline book-headline" />
        {wide && (
          <>
            <p className="m-0 mt-1 text-16 leading-[1.4] text-muted">{book ? `These are the real pages. ${numberWord(book.pages)} of them, on A4 or US Letter.` : "Making the pages…"}</p>
            <div className="mt-6 grid gap-2.5">
              {buttons}
              {notes}
            </div>
          </>
        )}
      </div>
      <div className="book-preview mt-1 tablet:mt-0">
        {book ? (
          <PreviewFrame html={book.html} wide={wide} frame={frame} />
        ) : (
          <div className="book-frame flex items-center justify-center rounded border border-line bg-highlight">
            {!error && (
              <p className="m-0 text-16 text-muted" role="status">
                Making the pages…
              </p>
            )}
          </div>
        )}
      </div>
      {!wide && (
        <div className="sticky bottom-[calc(var(--nav)+env(safe-area-inset-bottom))] z-1 -mx-(--gutter) mt-3 grid gap-2 bg-page px-(--gutter) pb-3 pt-2.5">
          {notes}
          {buttons}
        </div>
      )}
    </motion.section>
  )
}

/** The paged book's width on screen, with its margins and the desk round it (bookHtml.ts). */
const PAGED_WIDTH = 834

/**
 * The book in a frame. On a phone it reads as the phone's long page; on a
 * tablet it shows the paper sheets, scaled down to fit the column.
 */
function PreviewFrame({ html, wide, frame }: { html: string; wide: boolean; frame: React.RefObject<HTMLIFrameElement | null> }) {
  const box = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(1)
  useLayoutEffect(() => {
    if (!wide || !box.current) return
    const el = box.current
    const measure = () => setScale(Math.min(1, el.clientWidth / PAGED_WIDTH))
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [wide])
  return (
    <div ref={box} className="book-frame overflow-hidden rounded border border-line bg-page">
      <iframe
        ref={frame}
        title="The book, as it will be saved"
        // No scripts run in it. The same address lets the app print it.
        sandbox="allow-same-origin allow-modals"
        srcDoc={html}
        className="block border-0"
        style={wide ? { width: PAGED_WIDTH, height: `${100 / scale}%`, transform: `scale(${scale})`, transformOrigin: "0 0" } : { width: "100%", height: "100%" }}
      />
    </div>
  )
}

// ---------------------------------------------------------------- 84 and 84b: save the book

function sizeWords(bytes: number): string {
  const mb = bytes / 1_000_000
  if (mb < 1) return "under 1 MB"
  return `about ${mb < 10 ? Math.round(mb * 10) / 10 : Math.round(mb)} MB`.replace(".0 ", " ")
}

export function SaveBook({ device, tripId }: { device: Device; tripId: string }) {
  const { plan, photos, failed } = usePlanDoc(device, tripId)
  const { book, error } = useBook(device, tripId, plan, photos)
  const [file, setFile] = useState<File>()
  const [fileError, setFileError] = useState<string>()
  const [downloading, setDownloading] = useState(false)
  const [said, setSaid] = useState<string>()
  const [problem, setProblem] = useState<string>()
  const link = useRef<string | undefined>(undefined)

  useEffect(() => {
    if (!book || !plan) return
    let live = true
    setFile(undefined)
    bookFile(book, bookFileName(plan)).then(
      (f) => live && setFile(f),
      (e) => live && setFileError(`The book couldn’t be made: ${words(e)}`),
    )
    return () => {
      live = false
    }
    // A new book makes a new file; the plan only names it.
  }, [book])

  // The link to the file lasts while this screen is open, so a slow download still finds it.
  useEffect(
    () => () => {
      if (link.current) URL.revokeObjectURL(link.current)
    },
    [],
  )

  if (failed) return <p className="alert">{failed}</p>

  const download = () => {
    if (!file) return
    setSaid(undefined)
    setProblem(undefined)
    if (link.current) URL.revokeObjectURL(link.current)
    link.current = URL.createObjectURL(file)
    const a = document.createElement("a")
    a.href = link.current
    a.download = file.name
    a.rel = "noopener"
    document.body.append(a)
    a.click()
    a.remove()
    setDownloading(true)
  }

  const canShare = !!file && !!navigator.canShare?.({ files: [file] })
  const share = async () => {
    if (!file) return
    setSaid(undefined)
    setProblem(undefined)
    try {
      await navigator.share({ files: [file], title: file.name.replace(/\.html$/, "") })
      // The share sheet took it; only the other end knows if it arrived.
      setSaid("Book passed on. Check that it arrived.")
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") setSaid("The book wasn’t passed on.")
      else setProblem(`The book wasn’t passed on: ${words(e)}`)
    }
  }

  const print = () => {
    if (!book) return
    setSaid(undefined)
    setProblem(undefined)
    printBook(book.html).catch((e) => setProblem(`Not printed: ${words(e)}`))
  }

  const ready = !!file
  const err = error || fileError

  return (
    <motion.section aria-label="Save the book" className="tablet:grid tablet:grid-cols-[minmax(0,440px)_minmax(0,380px)] tablet:items-start tablet:gap-x-[58px]" {...appear}>
      <div className="grid gap-3">
        <div className="rounded border border-line px-4 pb-3.5 pt-3.5">
          <p className="m-0 break-words pt-nudge text-19 leading-[1.3]">{plan ? bookFileName(plan) : "The book"}</p>
          <p className="m-0 mt-1 text-16 leading-[1.4] text-muted">
            {file ? `One file, ${sizeWords(file.size)}. The photos, maps and words are all inside it.` : err ? "No file yet." : "Making the file…"}
          </p>
          {book && book.missing > 0 && <p className="m-0 mt-1 text-15 leading-[1.35] text-muted">{missingLine(book.missing)}</p>}
        </div>
        <AnimatePresence initial={false}>
          {downloading && (
            <motion.div key="downloading" className="rounded bg-highlight px-4 pb-3.5 pt-3.5" role="status" {...appear}>
              <p className="m-0 pt-nudge text-19 leading-[1.3]">Downloading.</p>
              <p className="m-0 mt-1 text-17 leading-[1.35]">It opens in any browser, also with no signal.</p>
              <p className="m-0 mt-2 text-16 leading-[1.4] text-muted">Your browser shows when it’s done. Look in its downloads.</p>
            </motion.div>
          )}
        </AnimatePresence>
        <motion.button type="button" className={`${BUTTON} m-0`} disabled={!ready} onClick={download} {...press}>
          {downloading ? "Download again" : "Download the book"}
        </motion.button>
        {err && (
          <p className="alert m-0" role="alert">
            {err}
          </p>
        )}
      </div>

      <div className="mt-7 grid gap-2 tablet:mt-0">
        <h2 className="m-0 text-15 font-normal text-muted">Other ways</h2>
        <motion.button type="button" className={`${BUTTON_SECONDARY} m-0`} disabled={!canShare} onClick={() => void share()} {...press}>
          Share it
        </motion.button>
        <p className="m-0 text-15 leading-[1.35] text-muted">{!ready || canShare ? `Opens your ${deviceWord()}’s own share sheet.` : "This browser can’t pass files on. Download it instead."}</p>
        <motion.button type="button" className={`${BUTTON_SECONDARY} m-0 mt-3`} disabled={!book} onClick={print} {...press}>
          Print it
        </motion.button>
        <p className="m-0 text-15 leading-[1.35] text-muted">{book ? `A4 or US Letter, ${pagesWord(book.pages)}.` : "A4 or US Letter."}</p>
        {(said || problem) && (
          <p className={problem ? "alert m-0 mt-2" : "m-0 mt-2 text-15 leading-[1.35] text-muted"} role={problem ? "alert" : "status"}>
            {problem || said}
          </p>
        )}
      </div>
    </motion.section>
  )
}
