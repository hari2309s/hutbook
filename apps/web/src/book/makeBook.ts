import { escapeHtml as escape, type PhotoBook, type PlanDoc } from "@hutbook/core"
import overpass300 from "@fontsource/overpass/files/overpass-latin-300-normal.woff2?url"
import overpass400 from "@fontsource/overpass/files/overpass-latin-400-normal.woff2?url"
import overpass700 from "@fontsource/overpass/files/overpass-latin-700-normal.woff2?url"
import newsreader from "../fonts/newsreader-latin-opsz-normal.woff2?url"
import type { Device } from "../sync/device.js"
import {
  bookCss,
  coverHtml,
  dayMapHtml,
  documentHtml,
  endHtml,
  footHtml,
  glanceHtml,
  headHtml,
  overviewMapsHtml,
  overviewTitleHtml,
  photosHtml,
  planHtml,
  saysHtml,
  sheetHtml,
  SHEET_W,
  walkHtml,
  type BookContent,
  type BookDay,
  type Fonts,
} from "./bookHtml.js"
import { gatherBook } from "./gather.js"
import { paginateDay, paginateOverview, type DaySheet, type Part } from "./paginate.js"
import type { RowPhoto } from "./photoRows.js"

// Making the book (D52): gather what it shows, measure each block with the
// book's own fonts in a hidden frame, cut the days into sheets, and write
// the page. For the app's preview the page links the app's fonts and photos;
// the downloaded file carries its own copies, so it opens anywhere, with no
// signal.

export type Book = {
  name: string
  /** Each sheet's HTML, footer included. */
  sheets: string[]
  /** The links to the photos the sheets use, while the preview is open. */
  urls: string[]
  /** The whole page, for the preview. */
  html: string
  /** The paged sheets, cover included. */
  pages: number
  /** Photos in the trip that aren't on this phone, so the book leaves them out. */
  missing: number
  /** Ends the preview's links to the photos. */
  release: () => void
}

const FONT_URLS: Fonts = { overpass300, overpass400, overpass700, newsreader }

async function dataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(r.result as string)
    r.onerror = () => reject(r.error ?? new Error("The file couldn’t be read."))
    r.readAsDataURL(blob)
  })
}

async function embeddedFonts(): Promise<Fonts> {
  const one = async (url: string) => {
    const r = await fetch(url)
    if (!r.ok) throw new Error("The book’s fonts couldn’t be read.")
    return dataUrl(new Blob([await r.arrayBuffer()], { type: "font/woff2" }))
  }
  return { overpass300: await one(overpass300), overpass400: await one(overpass400), overpass700: await one(overpass700), newsreader: await one(newsreader) }
}

// ---------------------------------------------------------------- measuring

type Measurer = { body: HTMLElement; doc: Document; space: number; close: () => void }

async function openMeasurer(css: string): Promise<Measurer> {
  const frame = document.createElement("iframe")
  frame.setAttribute("aria-hidden", "true")
  frame.tabIndex = -1
  // Scripts stay off; the app reads the frame's layout from outside.
  frame.setAttribute("sandbox", "allow-same-origin")
  frame.style.cssText = `position:fixed;left:-10000px;top:0;width:${SHEET_W + 200}px;height:1200px;border:0;visibility:hidden;pointer-events:none`
  frame.srcdoc = documentHtml("", css, [sheetHtml("", "", footHtml("Trip", 1, 1))], false)
  const loaded = new Promise<void>((resolve) => frame.addEventListener("load", () => resolve(), { once: true }))
  document.body.append(frame)
  await loaded
  const doc = frame.contentDocument
  if (!doc) {
    frame.remove()
    throw new Error("The book couldn’t be laid out.")
  }
  await Promise.all(["300 16px Overpass", "400 16px Overpass", "700 16px Overpass", "300 16px Newsreader"].map((f) => doc.fonts.load(f).catch(() => undefined)))
  // The body's height on a real sheet, with its footer.
  const space = (doc.querySelector(".body") as HTMLElement).clientHeight
  doc.body.innerHTML = sheetHtml("", "measure", "")
  return { body: doc.querySelector(".body") as HTMLElement, doc, space, close: () => frame.remove() }
}

const height = (el: Element | null) => (el ? el.getBoundingClientRect().height : 0)

function measureDay(m: Measurer, d: BookDay) {
  m.body.innerHTML = headHtml(d) + (d.lines.length ? planHtml(d.lines) : "") + (d.says.length ? saysHtml(d.says) : "") + (d.walk ? walkHtml(d.walk) : "") + (d.map ? dayMapHtml(d.map) : "")
  const q = (s: string) => m.body.querySelector(s)
  const plan = [...(q(".plan")?.children ?? [])].map(height)
  const sizes = { head: height(q(".day-h")), plan, says: height(q(".says")), walk: height(q(".wk")), map: d.map ? height(m.body.lastElementChild) : 0 }
  // Each caption's and author's line at its natural width.
  const line = `style="display:inline-block;white-space:nowrap"`
  m.body.innerHTML = d.photos.map((p) => `<figcaption><span ${line}>${escape(p.caption ?? "")}</span><br><span ${line} class="q">${escape(p.by)}</span></figcaption>`).join("")
  const caps = [...m.body.querySelectorAll("figcaption")]
  const photos: RowPhoto[] = d.photos.map((p, i) => {
    const [a, b] = [...caps[i]!.querySelectorAll("span")]
    return { aspect: p.width / p.height, captionWidth: p.caption ? (a?.getBoundingClientRect().width ?? 0) : 0, authorWidth: b?.getBoundingClientRect().width ?? 0 }
  })
  return { sizes, photos }
}


function dayBody(d: BookDay, parts: Part[], stand: boolean): string {
  return parts
    .map((p) => {
      switch (p.t) {
        case "head":
          return headHtml(d)
        case "plan":
          return planHtml(d.lines.slice(p.from, p.to))
        case "says":
          return saysHtml(d.says)
        case "walk":
          return walkHtml(d.walk!)
        case "map":
          return dayMapHtml(d.map!)
        case "photos":
          return photosHtml(d.photos.slice(p.from, p.to), p.rows, p.width, stand)
      }
    })
    .join("")
}

/** Shrinks a sheet's photos until the sheet really holds them, measured as it will be. */
function settle(m: Measurer, d: BookDay, sheet: DaySheet) {
  const photos = sheet.parts.find((p) => p.t === "photos")
  if (!photos || photos.t !== "photos") return
  m.doc.body.innerHTML = sheetHtml("", "", "")
  const body = m.doc.querySelector(".body") as HTMLElement
  body.style.cssText = `flex:none;height:${m.space}px`
  for (let i = 0; i < 6; i++) {
    body.innerHTML = dayBody(d, sheet.parts, true)
    const over = body.scrollHeight - body.clientHeight
    if (over <= 1) break
    const block = height(body.querySelector(".photos"))
    photos.width *= Math.max(0.5, (block - over - 2) / Math.max(block, 1))
  }
  m.doc.body.innerHTML = sheetHtml("", "measure", "")
  m.body = m.doc.querySelector(".body") as HTMLElement
}

// ---------------------------------------------------------------- the book

/** Lays out the gathered content as sheets: each sheet's body and class, before page numbers. */
async function layOut(content: BookContent, css: string): Promise<{ body: string; cls: string }[]> {
  const m = await openMeasurer(css)
  try {
    const sheets: { body: string; cls: string }[] = [{ body: coverHtml(content), cls: "cov" }]
    const o = content.overview
    if (o) {
      m.body.innerHTML = overviewTitleHtml(o) + overviewMapsHtml(o) + glanceHtml(content.days)
      const title = height(m.body.firstElementChild)
      const maps = o.far || o.area ? height(m.body.children[1] ?? null) : 0
      const glance = [...(m.body.querySelector(".glance")?.children ?? [])].map(height)
      for (const parts of paginateOverview({ title, maps, glance }, m.space)) {
        const body = parts.map((p) => (p.t === "title" ? overviewTitleHtml(o) : p.t === "maps" ? (o.far || o.area ? overviewMapsHtml(o) : "") : glanceHtml(content.days.slice(p.from, p.to)))).join("")
        sheets.push({ body, cls: "" })
      }
    }
    for (const d of content.days) {
      const { sizes, photos } = measureDay(m, d)
      for (const sheet of paginateDay({ hike: d.hike, photos }, sizes, m.space, SHEET_W)) {
        settle(m, d, sheet)
        sheets.push({ body: dayBody(d, sheet.parts, false), cls: sheet.more ? "more" : "" })
      }
    }
    sheets.push({ body: endHtml(content), cls: "" })
    return sheets
  } finally {
    m.close()
  }
}

/**
 * The book of a finished trip, for reading inside the app: it links the
 * app's own fonts, and the photos through links that last until `release`.
 */
export async function makeBook(device: Device, tripId: string, plan: PlanDoc, photos: PhotoBook, now = new Date()): Promise<Book> {
  const gathered = await gatherBook(device, tripId, plan, photos, async (b) => URL.createObjectURL(b), now)
  const release = () => {
    for (const u of gathered.urls) URL.revokeObjectURL(u)
  }
  try {
    const laid = await layOut(gathered.content, bookCss(FONT_URLS))
    const name = gathered.content.name
    const sheets = laid.map((s, i) => sheetHtml(s.body, s.cls, i === 0 ? "" : footHtml(name, i + 1, laid.length)))
    return { name, sheets, html: documentHtml(name, bookCss(FONT_URLS), sheets, false), pages: laid.length, missing: gathered.missing, urls: gathered.urls, release }
  } catch (e) {
    release()
    throw e
  }
}

/**
 * The book as one file that carries everything it shows: the fonts and
 * photos inside it, so it opens in any browser with no signal. The photos
 * reach people only this way (D52), so a photo that can't be put in stops
 * the file rather than leaving a gap that works only on this phone.
 */
export async function bookFile(book: Book, fileName: string): Promise<File> {
  let body = book.sheets.join("\n")
  for (const url of book.urls) {
    const r = await fetch(url)
    if (!r.ok) throw new Error("A photo couldn’t be read")
    body = body.replaceAll(url, await dataUrl(await r.blob()))
  }
  if (body.includes("blob:")) throw new Error("A photo couldn’t be put in the book")
  const html = documentHtml(book.name, bookCss(await embeddedFonts()), [body], true)
  return new File([html], fileName, { type: "text/html" })
}

/** The book's file name: the trip's name, as people wrote it, as a page ("Amsterdam, tulips and windmills.html"). */
export function bookFileName(plan: PlanDoc): string {
  const name = (plan.name.trim() || "Our trip").replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80)
  return `${name}.html`
}
