import { APP_NAME } from "./brand.js"
import { escapeHtml } from "./exportPage.js"

// Design 27: the page a wedding guest gets. One HTML file that opens in any
// browser, with no app and no network. The guest answers each part; the page
// makes a short reply they send back themselves (share sheet or copy). The
// page never says the reply arrived: it can't know (rule 2).

export type GuestPagePart = { id: string; day: string; time?: string; name: string; note?: string }

export type GuestPage = {
  trip: string
  guest: string
  guestName: string
  /** "Hannah and Emre": the part after the first word is drawn in the serif. */
  title: string
  /** "Sat 25 September, Lübbenau". */
  when: string
  parts: GuestPagePart[]
  /** Whether they're invited to every part for guests. */
  all: boolean
  /** A line about getting there, as the host wrote it. */
  travel?: string
  host: string
  madeAt: string
  /** An SVG of the area, already drawn from real map data, or nothing. */
  map?: string
}

const NUMBER = ["no parts", "the one part", "both", "all three", "all four", "all five"]

export function guestPage(p: GuestPage): string {
  const e = escapeHtml
  const [first, ...rest] = p.title.split(" ")
  const invited = p.all ? `you’re invited to ${NUMBER[p.parts.length] ?? `all ${p.parts.length}`}` : `you’re invited to ${p.parts.length === 1 ? "one part" : `${p.parts.length} parts`}`
  const parts = p.parts
    .map(
      (x) => `<li data-id="${e(x.id)}">
<span class="time">${e(x.time ?? "")}</span>
<div class="what"><p class="pname">${e(x.name)}</p>${x.note ? `<p class="pnote">${e(x.note)}</p>` : ""}
<div class="pair"><button type="button" data-a="yes">I’ll be there</button><button type="button" data-a="no">Can’t make it</button></div></div>
</li>`,
    )
    .join("\n")
  const ics = p.parts.map((x) => ({ day: x.day, time: x.time ?? "", name: x.name, note: x.note ?? "" }))

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${e(p.title)}: for ${e(p.guestName)}</title>
<style>
body { margin: 0 auto; max-width: 430px; padding: 0 20px 32px; background: #FCFAF7; color: #24282D; font: 16px/1.4 -apple-system, "Segoe UI", Roboto, sans-serif; }
:focus-visible { outline: 2px solid #24282D; outline-offset: 2px; }
input:focus { outline: 2px solid #24282D; outline-offset: 1px; }
.map { position: relative; margin: 0 -20px; }
.map svg { display: block; width: 100%; height: auto; }
.map .src { position: absolute; right: 20px; top: 8px; margin: 0; font-size: 13px; }
.map::after { content: ""; position: absolute; left: 0; right: 0; bottom: 0; height: 37px; background: linear-gradient(rgba(252,250,247,0), #FCFAF7); }
.name { margin: 20px 0 0; font-size: 19px; font-weight: 700; }
h1 { margin: 8px 0 12px; font-size: 40px; font-weight: 300; line-height: 1.08; letter-spacing: -0.03em; }
h1 span { color: #7C4B34; font-family: Georgia, serif; font-size: 1.08em; }
.when { margin: 0; font-size: 17px; }
.quiet { margin: 4px 0 0; color: #464E57; font-size: 15px; }
ul { list-style: none; margin: 14px 0 0; padding: 0; }
li { display: grid; grid-template-columns: 64px 1fr; gap: 6px; padding: 14px 0; border-top: 1px solid #D8C8BB; }
li:last-child { border-bottom: 1px solid #D8C8BB; }
.time { color: #96634A; font-family: Georgia, serif; font-size: 24px; font-weight: 300; }
.pname { margin: 0; font-size: 17px; }
.pnote { margin: 0; color: #464E57; font-size: 15px; }
.pair { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 10px; }
button { min-height: 48px; border: 1px solid #6B7179; border-radius: 4px; background: #FCFAF7; color: #24282D; font: inherit; font-size: 15px; cursor: pointer; }
button[aria-pressed="true"] { border-color: #24282D; background: #24282D; color: #FCFAF7; }
fieldset { margin: 18px 0 0; padding: 0; border: 0; }
legend { padding: 0; font-size: 17px; }
.food { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-top: 8px; }
label { display: block; margin-top: 14px; color: #464E57; font-size: 15px; }
input { box-sizing: border-box; width: 100%; min-height: 48px; margin-top: 4px; padding: 0 12px; border: 1px solid #6B7179; border-radius: 4px; background: #FCFAF7; color: #24282D; font: inherit; }
.left { margin: 18px 0 0; font-size: 17px; }
.main { width: 100%; margin-top: 14px; border-color: #24282D; background: #24282D; color: #FCFAF7; font-size: 16px; }
.second { width: 100%; margin-top: 10px; }
textarea { box-sizing: border-box; width: 100%; min-height: 96px; margin-top: 10px; padding: 10px; border: 1px solid #6B7179; border-radius: 4px; font: 14px/1.4 ui-monospace, Menlo, monospace; }
.made { margin: 18px 0 0; color: #464E57; font-size: 14px; }
@media print { button, .pair, textarea { display: none; } }
</style>
</head>
<body>
${p.map ? `<div class="map">${p.map}<p class="src">Map: Natural Earth</p></div>` : `<p class="name">${e(APP_NAME)}</p>`}
<h1>${e(first ?? "")} <span>${e(rest.join(" "))}</span></h1>
<p class="when">${e(p.when)}</p>
<p class="quiet">${e(p.guestName)}, ${e(invited)}.</p>
<ul id="parts">
${parts}
</ul>
<fieldset>
<legend>What do you eat?</legend>
<div class="food" id="food"><button type="button" data-f="all">Everything</button><button type="button" data-f="vegetarian">Vegetarian</button><button type="button" data-f="vegan">Vegan</button></div>
<label>Anything you can’t eat? (optional)<input id="cant" maxlength="200" placeholder="Nuts"></label>
</fieldset>
<p class="left" id="left"></p>
${p.travel ? `<p class="quiet">${e(p.travel)}</p>` : ""}
<button type="button" class="main" id="send">Send my reply to ${e(p.host)}</button>
<p class="quiet" id="said" role="status"></p>
<textarea id="code" readonly hidden aria-label="Your reply"></textarea>
<button type="button" class="second" id="cal">Add to my calendar</button>
<p class="made">Made by ${e(p.host)} with ${e(APP_NAME)} on ${e(new Date(p.madeAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }))}. Times can change: ${e(p.host)} will send a new page if they do.</p>
<script>
(function () {
  var answers = {}, food = "";
  var ids = ${JSON.stringify(p.parts.map((x) => x.id))};
  var parts = ${JSON.stringify(ics)};
  function left() {
    var n = ids.filter(function (id) { return !answers[id]; }).length;
    document.getElementById("left").textContent = n === 0 ? "All answered." : n + " still to answer";
  }
  document.querySelectorAll("#parts li").forEach(function (li) {
    li.querySelectorAll("button").forEach(function (b) {
      b.setAttribute("aria-pressed", "false");
      b.onclick = function () {
        answers[li.dataset.id] = b.dataset.a;
        li.querySelectorAll("button").forEach(function (x) { x.setAttribute("aria-pressed", String(x === b)); });
        left();
      };
    });
  });
  document.querySelectorAll("#food button").forEach(function (b) {
    b.setAttribute("aria-pressed", "false");
    b.onclick = function () {
      food = b.dataset.f;
      document.querySelectorAll("#food button").forEach(function (x) { x.setAttribute("aria-pressed", String(x === b)); });
    };
  });
  left();
  function b64(s) {
    var bytes = new TextEncoder().encode(s), bin = "";
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\\+/g, "-").replace(/\\//g, "_").replace(/=+$/, "");
  }
  document.getElementById("send").onclick = function () {
    var cant = document.getElementById("cant").value.trim();
    var body = { v: 1, t: ${JSON.stringify(p.trip)}, g: ${JSON.stringify(p.guest)}, a: answers, m: new Date().toISOString() };
    if (food) body.f = food;
    if (cant) body.c = cant;
    var words = ${JSON.stringify(p.parts.map((x) => x.name))}.map(function (n, i) {
      var a = answers[ids[i]];
      return n + ": " + (a === "yes" ? "yes" : a === "no" ? "no" : "not answered");
    }).join(", ");
    var text = ${JSON.stringify(p.guestName)} + " – " + words + ".\\n\\nHUTBOOK-REPLY " + b64(JSON.stringify(body));
    var code = document.getElementById("code"), said = document.getElementById("said");
    code.value = text;
    code.hidden = false;
    if (navigator.share) {
      navigator.share({ text: text }).then(function () {
        said.textContent = "Passed on. Check with " + ${JSON.stringify(p.host)} + " that it arrived.";
      }, function () { said.textContent = "Not sent. You can copy your reply below and send it any way you like."; });
    } else {
      code.select();
      said.textContent = "Copy your reply below and send it to " + ${JSON.stringify(p.host)} + " any way you like.";
    }
  };
  document.getElementById("cal").onclick = function () {
    var stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\\.\\d+/, "");
    var lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Hutbook//guest page//EN"];
    parts.forEach(function (x, i) {
      if (answers[ids[i]] === "no") return;
      var d = x.day.replace(/-/g, "");
      lines.push("BEGIN:VEVENT", "UID:" + ids[i] + "@hutbook", "DTSTAMP:" + stamp,
        x.time ? "DTSTART:" + d + "T" + x.time.replace(":", "") + "00" : "DTSTART;VALUE=DATE:" + d,
        "SUMMARY:" + (x.name + " – " + ${JSON.stringify(p.title)}).replace(/[,;]/g, "\\\\$&"),
        x.note ? "DESCRIPTION:" + x.note.replace(/[,;]/g, "\\\\$&") : "", "END:VEVENT");
    });
    lines.push("END:VCALENDAR");
    var a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([lines.filter(Boolean).join("\\r\\n")], { type: "text/calendar" }));
    a.download = "wedding.ics";
    a.click();
  };
})();
</script>
</body>
</html>
`
}
