// What to call this device on screen: "this tablet" on a large touch screen
// (tablet designs), "this computer" with a mouse, otherwise "this phone".
// Worked out once: a device doesn't change what it is while the app is open.

let word: "phone" | "tablet" | "computer" | undefined

export function deviceWord(): "phone" | "tablet" | "computer" {
  if (word) return word
  if (typeof matchMedia !== "function") return (word = "phone")
  const touch = matchMedia("(pointer: coarse)").matches
  const short = Math.min(screen.width, screen.height)
  word = !touch ? "computer" : short >= 600 ? "tablet" : "phone"
  return word
}
