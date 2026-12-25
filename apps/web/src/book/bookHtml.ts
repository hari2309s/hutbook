import { escapeHtml as esc } from "@hutbook/core"
import { splitHeadline } from "../Headline.js"
import { PAPER } from "./paper.js"
import { phonePairs } from "./photoRows.js"

// The finished trip's book as one HTML page (designs 85 to 91, D52). It
// prints as sheets that fit both A4 and US Letter with the same page numbers,
// and reads as one long page on a phone. Everything is inside the one file:
// fonts, photos and maps. No script: it is a page to read, nothing runs.

export type BookPhoto = { id: string; src: string; width: number; height: number; caption?: string; by: string }
export type PlanLine = { time?: string; text: string; right?: string }
export type Said = { text: string; by: string }
export type Walk = { name: string; summary: string; mapP: string; mapF: string; profP?: string; profF?: string; credit: string }
export type DayMap = { p: string; f: string; credit: string }

export type BookDay = {
  date: string
  /** "14" */
  number: string
  /** "Wednesday 14 April" */
  long: string
  /** "Wed" */
  short: string
  title: string
  lines: PlanLine[]
  says: Said[]
  walk?: Walk
  map?: DayMap
  photos: BookPhoto[]
  hike: boolean
  /** The day's line in the list of days, and what goes after it ("4.3 km, 599 m up", "Celebration"). */
  glance: string
  extra?: string
}

export type Overview = {
  heading: string
  far?: { p: string; f: string }
  area?: { p: string; f: string }
  /** The two maps side by side, for a journey that runs north and south. */
  pair: boolean
  /** The paged width of the map on the left, when they are side by side. */
  farWidth?: number
  credit: string
}

export type BookContent = {
  name: string
  cover?: BookPhoto
  /** "12 to 16 April 2027" */
  dates: string
  /** "John and Anastasiia" */
  people: string
  overview?: Overview
  days: BookDay[]
  /** "Saturday 17 April 2027" */
  madeOn: string
  appName: string
  tagline: string
}

export type Fonts = { overpass300: string; overpass400: string; overpass700: string; newsreader: string }

/** The paged sheet's width in px (182 mm, A4's width less its margins), and its height (246 mm, US Letter's height less its margins). */
export const SHEET_W = 688
export const SHEET_H = 929
export const BODY_GAP = 18

const P = PAPER

export function bookCss(f: Fonts): string {
  return `@font-face{font-family:Overpass;font-weight:300;font-display:swap;src:url(${f.overpass300}) format("woff2")}
@font-face{font-family:Overpass;font-weight:400;font-display:swap;src:url(${f.overpass400}) format("woff2")}
@font-face{font-family:Overpass;font-weight:700;font-display:swap;src:url(${f.overpass700}) format("woff2")}
@font-face{font-family:Newsreader;font-weight:300;font-display:swap;src:url(${f.newsreader}) format("woff2")}
*{box-sizing:border-box}html{-webkit-text-size-adjust:100%}
body{margin:0;background:${P.page};color:${P.ink};font-family:Overpass,Arial,sans-serif;font-weight:400;font-size:16px;line-height:1.4;-webkit-print-color-adjust:exact;print-color-adjust:exact}
h1,h2,h3,p,ul,figure,blockquote{margin:0;padding:0}ul{list-style:none}svg,img{display:block;max-width:100%}
h1,h2{font-weight:300;letter-spacing:-.03em;line-height:1.06}
h1 i,h2 i,.se{font-family:Newsreader,Georgia,serif;font-weight:300;font-style:normal;letter-spacing:-.035em}h1 i,h2 i{color:${P.headSerif};font-size:1.13em}
.se{color:${P.figure};white-space:nowrap}.q{color:${P.quiet}}
figure,.plan li,.glance li,.say,.mapbox{break-inside:avoid;page-break-inside:avoid}
.ph{border:1px solid ${P.border};border-radius:4px;width:100%;object-fit:contain;background:${P.page}}
.map{border-radius:4px}.mapbox svg{width:100%;height:auto}
figcaption{font-size:14px;line-height:1.35;padding-top:7px}figcaption .q{display:block}
.day-h{display:flex;align-items:center;gap:18px}.day-h .se{font-size:84px;line-height:.85;padding-top:8px}
.plan li{display:flex;gap:18px;border-top:1px solid ${P.divider};padding:7px 0 4px;align-items:baseline}
.plan .se{width:var(--tw,62px);flex:none;font-size:21px;line-height:1.2}.plan b{font-weight:400;font-size:17px}.plan .q{font-size:15px}
.say p{font-weight:300;font-size:22px;line-height:1.32;letter-spacing:-.01em}.say .by{font-size:15px;font-weight:400;letter-spacing:0;padding-top:3px}
.glance li{display:flex;gap:14px;border-top:1px solid ${P.divider};padding:6px 0 3px;align-items:baseline}
.glance .se{width:38px;flex:none;font-size:27px;line-height:1.1}.glance .wd{width:34px;flex:none;font-size:15px}.glance b{font-weight:400;font-size:17px;margin-right:10px}.glance .ex{font-size:15px;display:inline-block}
.src{font-size:14px;line-height:1.4;padding-top:6px}
.wk{display:flex;flex-direction:column;gap:18px}.walk{display:flex;align-items:baseline;gap:14px;flex-wrap:wrap}.walk b{font-weight:400;font-size:18px}.walk .se{font-size:26px;line-height:1.1}
.foot{display:flex;justify-content:space-between;gap:20px;font-size:14px;color:${P.quiet}}
.fade{background:linear-gradient(${P.fadeTop},${P.fadeMid} 46%,${P.page})}
@media print,(min-width:760px){.f{display:none!important}
.sheet{width:100%;display:flex;flex-direction:column;overflow:hidden;break-after:page;page-break-after:always;break-inside:avoid}
.sheet:last-of-type{break-after:auto;page-break-after:auto}
.body{flex:1;min-height:0;display:flex;flex-direction:column;gap:${BODY_GAP}px}.foot{padding-top:10px}
.day-h h2{font-size:42px}
.plan li>span:last-child{flex:1;display:flex;justify-content:space-between;gap:16px;align-items:baseline}.plan .q{text-align:right}
.photos{display:flex;flex-direction:column;gap:14px;align-items:flex-start}.row{display:flex;gap:14px;align-items:flex-start}.row figure{min-width:0}.row img{height:auto}
.says{display:grid;gap:14px}.says.two{grid-template-columns:1fr 1fr;gap:26px}
.pair{display:flex;gap:14px}.pair .mapbox:first-child{flex:none}
.cover{position:relative;flex:1;display:flex;flex-direction:column}.cover h1{font-size:88px}.cover .fade{border-radius:4px;flex:1}
.cover .who{display:flex;justify-content:space-between;align-items:baseline;gap:20px;border-top:1px solid ${P.border};padding-top:12px;margin-top:26px;font-size:19px}.cover .who .se{font-size:26px}
.cover figure img{width:auto;max-width:100%;max-height:600px;height:auto}
.end{flex:1;display:flex;flex-direction:column;justify-content:flex-end;gap:6px;font-size:17px}.end .hb{font-weight:700;font-size:19px;letter-spacing:-.02em}
.measure{height:auto!important;overflow:visible!important}.measure .body{flex:none}
}
@media print{body{background:none}.sheet{width:182mm;height:246mm;margin:0 auto}}
@media screen and (max-width:759px){.p{display:none!important}
.sheet{display:block;padding:34px 20px 36px;border-top:1px solid ${P.divider}}.sheet:first-of-type{border-top:0}.sheet.cov{padding-top:0}.foot{display:none}
.body>*+*,.cover>*+*{margin-top:22px}
.day-h{gap:14px}.day-h h2{font-size:31px}.day-h .se{font-size:64px}
.row{display:contents}.photos{display:flex;flex-wrap:wrap;gap:18px 12px}.photos figure{flex:none!important;width:100%}.photos figure.half{width:calc(50% - 6px)}.photos img{height:auto}
.sheet.more{border-top:0;padding-top:0;margin-top:-14px}.more .day-h{display:none}.more .body>.day-h+*{margin-top:0}
.says{display:grid;gap:18px}.pair>*+*{margin-top:12px}.pair>.mapbox{width:auto!important}.plan .q{display:block}
.cover h1{font-size:52px}.cover .fade{margin:0 -20px;height:330px}.cover .who{border-top:1px solid ${P.border};padding-top:12px}.cover .who .se{display:block;font-size:24px}
.cover figure{margin:0 -20px}.cover figure img{border-width:0 0 1px;border-radius:0;height:auto}
.end{padding-top:40px;display:grid;gap:6px}.end .hb{font-weight:700;font-size:18px}
}
@page{margin:14mm}
@media screen and (min-width:760px){body{background:${P.desk};padding:20px}.sheet{box-sizing:content-box;width:${SHEET_W}px;height:${SHEET_H}px;background:${P.page};padding:14mm;margin:0 auto 20px}}
`
}

const title = (text: string) => {
  const [a, b] = splitHeadline(text)
  return `${esc(a)}${a && b ? " " : ""}${b ? `<i>${esc(b)}</i>` : ""}`
}

// ---------------------------------------------------------------- blocks

export function coverHtml(c: BookContent): string {
  const pic = c.cover
    ? `<figure><img class="ph" src="${c.cover.src}" width="${c.cover.width}" height="${c.cover.height}" alt="${esc(c.cover.caption || "The cover photo")}"></figure><div class="p" style="flex:1"></div>`
    : `<div class="fade" aria-hidden="true"></div>`
  return `<div class="cover">${pic}<h1>${title(c.name || "Our trip")}</h1><div class="who"><span class="se">${esc(c.dates)}</span><span>${esc(c.people)}</span></div></div>`
}

export function headHtml(d: BookDay): string {
  return `<header class="day-h"><span class="se">${esc(d.number)}</span><div><p class="q">${esc(d.long)}</p><h2>${title(d.title)}</h2></div></header>`
}

export function planHtml(lines: PlanLine[]): string {
  // Times as the phone shows them: "08:30", or "8:30 AM", which needs a wider column.
  const wide = lines.some((l) => /[a-z]/i.test(l.time ?? ""))
  return `<ul class="plan"${wide ? ` style="--tw:98px"` : ""}>${lines
    .map((l) => `<li><span class="se">${esc(l.time ?? "")}</span><span><b>${esc(l.text)}</b>${l.right ? `<span class="q">${esc(l.right)}</span>` : ""}</span></li>`)
    .join("")}</ul>`
}

export function saysHtml(says: Said[]): string {
  return `<div class="says${says.length === 2 ? " two" : ""}">${says.map((s) => `<blockquote class="say"><p>${esc(s.text)}</p><p class="q by">${esc(s.by)}</p></blockquote>`).join("")}</div>`
}

export function walkHtml(w: Walk): string {
  const prof = w.profP && w.profF ? `<div class="mapbox"><div class="p">${w.profP}</div><div class="f">${w.profF}</div>` : `<div class="mapbox">`
  return `<div class="wk"><div class="walk"><b>${esc(w.name)}</b><span class="se">${esc(w.summary)}</span></div><div class="mapbox"><div class="p">${w.mapP}</div><div class="f">${w.mapF}</div></div>${prof}<p class="src q">${esc(w.credit)}</p></div></div>`
}

export function dayMapHtml(m: DayMap): string {
  return `<div class="mapbox"><div class="p">${m.p}</div><div class="f">${m.f}</div><p class="src q">${esc(m.credit)}</p></div>`
}

function figure(p: BookPhoto, style: string, half: boolean, stand: boolean): string {
  const alt = p.caption ? `${p.caption}. ${p.by}` : `A photo by ${p.by}`
  // For measuring, a box of the photo's shape stands in for it: nothing to load.
  const img = stand
    ? `<div class="ph" style="box-sizing:content-box;width:calc(100% - 2px);aspect-ratio:${p.width}/${p.height}"></div>`
    : `<img class="ph" src="${p.src}" width="${p.width}" height="${p.height}" alt="${esc(alt)}">`
  return `<figure${half ? ` class="half"` : ""}${style ? ` style="${style}"` : ""}>${img}<figcaption>${p.caption ? esc(p.caption) : ""}<span class="q">${esc(p.by)}</span></figcaption></figure>`
}

/** Photos in rows for paper; on a phone the same photos stack at full width, two upright ones side by side. */
export function photosHtml(photos: BookPhoto[], rows: number[], width: number, stand = false): string {
  const halves = phonePairs(photos.map((p) => p.width / p.height))
  let at = 0
  let s = `<div class="photos">`
  for (const k of rows) {
    s += `<div class="row" style="width:${(width * 100).toFixed(2)}%">`
    for (let i = at; i < at + k; i++) {
      const p = photos[i]!
      s += figure(p, `flex:${(p.width / p.height).toFixed(4)} 1 0`, halves[i]!, stand)
    }
    s += `</div>`
    at += k
  }
  return `${s}</div>`
}

export function overviewTitleHtml(o: Overview): string {
  return `<h2 style="font-size:42px">${title(o.heading)}</h2>`
}

export function overviewMapsHtml(o: Overview): string {
  const box = (m: { p: string; f: string }, style = "") => `<div class="mapbox"${style}><div class="p">${m.p}</div><div class="f">${m.f}</div></div>`
  const credit = `<p class="src q">${esc(o.credit)}</p>`
  if (o.far && o.area && o.pair) return `<div class="mapbox"><div class="pair">${box(o.far, ` style="width:${o.farWidth ?? 250}px"`)}${box(o.area, ` style="flex:1"`)}</div>${credit}</div>`
  return `<div class="mapbox">${o.far ? box(o.far) : ""}${o.far && o.area ? `<div style="height:14px"></div>` : ""}${o.area ? box(o.area) : ""}${credit}</div>`
}

export function glanceHtml(days: BookDay[]): string {
  return `<ul class="glance">${days
    .map((d) => `<li><span class="se">${esc(d.number)}</span><span class="q wd">${esc(d.short)}</span><span><b>${esc(d.glance)}</b>${d.extra ? `<span class="q ex">${esc(d.extra)}</span>` : ""}</span></li>`)
    .join("")}</ul>`
}

export function endHtml(c: BookContent): string {
  return `<div class="end"><p>Written by ${esc(c.people)}</p><p class="q">Made on ${esc(c.madeOn)}</p><p style="padding-top:22px"><span class="hb">${esc(c.appName)}</span></p><p class="q">${esc(c.tagline)}</p></div>`
}

export function footHtml(name: string, page: number, pages: number): string {
  return `<footer class="foot"><span>${esc(name)}</span><span>Page ${page} of ${pages}</span></footer>`
}

/** One sheet: its blocks, and the footer unless it is the cover. */
export function sheetHtml(body: string, cls: string, foot: string): string {
  return `<section class="sheet${cls ? ` ${cls}` : ""}"><div class="body">${body}</div>${foot}</section>`
}

/**
 * The whole page. The downloaded file says it loads nothing from anywhere:
 * everything it shows is inside it. The app's own preview leaves that out,
 * since it links the app's fonts and photos instead of carrying copies.
 */
export function documentHtml(name: string, css: string, sheets: string[], selfContained = true): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
${selfContained ? `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'">\n` : ""}<title>${esc(name)}</title>
<style>
${css}</style>
</head>
<body>
${sheets.join("\n")}
</body>
</html>
`
}
