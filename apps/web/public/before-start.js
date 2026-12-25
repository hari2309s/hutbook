// Runs before the app starts and before the first paint, from its own file
// so the Content-Security-Policy in vercel.json needs no inline scripts.

// The landing page lives at /welcome/. Without the slash, a host may hand
// over the app instead: go on to the landing page before the app starts.
if (location.pathname === "/welcome") location.replace("/welcome/" + location.search + location.hash)

// Pick light or dark before the first paint, so the page doesn't flash (D22).
try {
  var t = localStorage.getItem("hutbook-theme")
  if (t !== "light" && t !== "dark") t = matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"
  // Stretch mode (design 36): dark, with true black behind everything.
  if (localStorage.getItem("hutbook-stretch") === "on") {
    t = "dark"
    document.documentElement.dataset.stretch = "on"
  }
  // Night colours (design 22): dark until the sunrise worked out last time.
  if (localStorage.getItem("hutbook-night") === "on") {
    var n = JSON.parse(localStorage.getItem("hutbook-night-now") || "null")
    if (n && n.dark && n.until > Date.now()) t = "dark"
  }
  document.documentElement.dataset.theme = t
  // The browser's bar takes the colour at the top of the app, where the fade
  // starts (--fade-start in styles.css, not loaded yet), for this theme, not
  // only the phone's. src/platform/theme.ts keeps it up to date afterwards.
  var top = document.documentElement.dataset.stretch ? "#3A2A22" : t === "dark" ? "#8A604C" : "#C79F8B"
  var tags = document.querySelectorAll('meta[name="theme-color"]')
  for (var i = 0; i < tags.length; i++) {
    tags[i].removeAttribute("media")
    tags[i].content = top
  }
} catch (e) {}
