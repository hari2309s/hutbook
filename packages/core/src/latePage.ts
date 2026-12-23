import { APP_NAME } from "./brand.js"
import { escapeHtml } from "./exportPage.js"

// Design 45: the page a trusted contact keeps for if the person is late.
// One HTML file that opens in any browser, with no app and no network. It
// shows what was known when the page was made, and says when that was
// (rule 2). A small script only reads the contact's own clock to say whether
// the check-in time has passed; without it the page still reads the same.

export type LatePage = {
  /** The person on the trip. */
  who: string
  /** The contact the page is for. */
  contact: string
  /** ISO time they planned to check in by. */
  due: string
  /** ISO time the page was made. */
  madeAt: string
  route?: string
  carrying?: string
  lastKnown?: { at: string; lat: number; lon: number; accuracy: number }
  /** An SVG of the trip's area, already drawn from real map data, or nothing. */
  map?: string
  /** Shown only when given: what to do if worried, and a number to call. */
  worried?: { text: string; call?: { label: string; number: string } }
}

const fmt = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).replace(",", "")

const deg = (v: number, pos: string, neg: string) => `${Math.abs(v).toFixed(4)}° ${v >= 0 ? pos : neg}`

export function latePage(p: LatePage): string {
  const e = escapeHtml
  const rows: [string, string][] = [
    ["Last known", p.lastKnown ? `${fmt(p.lastKnown.at)}, ${deg(p.lastKnown.lat, "North", "South")}, ${deg(p.lastKnown.lon, "East", "West")}, within ${Math.round(p.lastKnown.accuracy)} m` : "No position when this page was made"],
    ...(p.carrying ? ([["Carrying", p.carrying]] as [string, string][]) : []),
    ...(p.route ? ([["Route", p.route]] as [string, string][]) : []),
    ["Not known", `Anything after ${fmt(p.madeAt)}, when this page was made`],
  ]
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${e(APP_NAME)}: if ${e(p.who)} is late</title>
<style>
body { margin: 0 auto; max-width: 430px; padding: 0 20px 32px; background: #FCFAF7; color: #24282D; font: 16px/1.4 -apple-system, "Segoe UI", Roboto, sans-serif; }
.name { margin: 20px 0 0; font-size: 19px; font-weight: 700; }
.map { position: relative; margin: 0 -20px; }
.map svg { display: block; width: 100%; height: auto; }
.map .name { position: absolute; left: 20px; top: 0; }
.map .src { position: absolute; right: 20px; bottom: 40px; margin: 0; font-size: 13px; }
.map::after { content: ""; position: absolute; left: 0; right: 0; bottom: 0; height: 37px; background: linear-gradient(rgba(252,250,247,0), #FCFAF7); }
h1 { margin: 4px 0 12px; font-size: 36px; font-weight: 300; line-height: 1.08; letter-spacing: -0.03em; }
h1 span { color: #7C4B34; font-family: Georgia, serif; font-size: 1.12em; }
.lead { margin: 0; font-size: 17px; }
.quiet { margin: 6px 0 0; color: #464E57; font-size: 15px; }
dl { margin: 14px 0 0; }
dl div { display: grid; grid-template-columns: 104px 1fr; padding: 12px 0 7px; border-top: 1px solid #D8C8BB; }
dl div:last-child { border-bottom: 1px solid #D8C8BB; }
dt { color: #464E57; font-size: 15px; }
dd { margin: 0; }
.worried { margin: 14px 0 0; font-size: 17px; font-weight: 700; }
.call, .share { display: flex; align-items: center; justify-content: center; margin-top: 12px; border-radius: 4px; text-decoration: none; font: inherit; }
.call { min-height: 62px; background: #24282D; color: #FCFAF7; font-size: 19px; }
.share { width: 100%; min-height: 48px; border: 1px solid #6B7179; background: #FCFAF7; color: #24282D; }
.made { margin: 18px 0 0; color: #464E57; font-size: 14px; }
@media print { .call, .share { display: none; } }
</style>
</head>
<body>
${p.map ? `<div class="map">${p.map}<p class="name">${e(APP_NAME)}</p><p class="src">Map: Natural Earth</p></div>` : `<p class="name">${e(APP_NAME)}</p>`}
<h1 id="title">No check-in <span>received?</span></h1>
<p class="lead" id="lead">${e(p.who)} planned to check in with ${e(p.contact)} by ${e(fmt(p.due))}.</p>
<p class="quiet">This doesn’t have to mean trouble. There may be no signal where ${e(p.who)} is, and phones run out of battery.</p>
<dl>
${rows.map(([k, v]) => `<div><dt>${e(k)}</dt><dd>${e(v)}</dd></div>`).join("\n")}
</dl>
${
  p.worried
    ? `<p class="worried">${e(p.worried.text)}</p>${p.worried.call ? `<a class="call" href="tel:${e(p.worried.call.number.replace(/[^\d+]/g, ""))}">${e(p.worried.call.label)}</a>` : ""}`
    : ""
}
<button type="button" class="share" id="share" hidden>Share this page</button>
<p class="made">Made by ${e(p.who)} with ${e(APP_NAME)} on ${e(fmt(p.madeAt))}. It doesn’t change after that.</p>
<script>
(function () {
  var due = new Date(${JSON.stringify(p.due)});
  var now = new Date();
  var at = function (d) { return d.toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }); };
  var lead = document.getElementById("lead");
  if (now < due) {
    document.getElementById("title").innerHTML = "Not late <span>yet</span>";
    lead.textContent = ${JSON.stringify(p.who)} + " plans to check in by " + at(due) + ". Open this page again if you haven’t heard by then.";
  } else {
    lead.textContent = ${JSON.stringify(p.who)} + " planned to check in by " + at(due) + ". It’s now " + at(now) + ".";
  }
  var b = document.getElementById("share");
  if (navigator.share) {
    b.hidden = false;
    b.onclick = function () { navigator.share({ title: document.title, url: location.href }).catch(function () {}); };
  }
})();
</script>
</body>
</html>
`
}
