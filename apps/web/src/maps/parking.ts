// Where a kept map waits between screens: off screen and unseen, each in its
// own spot at the size it was last shown, so it isn't resized (and wiped)
// while it waits. Moving the map's own element keeps its drawing context,
// its tiles and its copy of the world map: phones allow only a few drawing
// contexts at once, and starting a map again takes a while on a phone.

let parking: HTMLDivElement | undefined

/** Puts a map's element out of sight, at the size it has now. */
export function park(el: HTMLDivElement): void {
  if (!parking) {
    parking = document.createElement("div")
    parking.setAttribute("aria-hidden", "true")
    Object.assign(parking.style, { position: "fixed", top: "0", left: "-10000px", visibility: "hidden", pointerEvents: "none" })
    document.body.appendChild(parking)
  }
  const { width, height } = el.getBoundingClientRect()
  const spot = document.createElement("div")
  if (width && height) Object.assign(spot.style, { width: `${width}px`, height: `${height}px` })
  spot.appendChild(el)
  parking.appendChild(spot)
}

/** Moves a map's element into a screen's box, leaving no empty spot behind. */
export function moveTo(el: HTMLDivElement, box: HTMLElement): void {
  const spot = el.parentElement
  box.appendChild(el)
  if (spot && spot.parentElement === parking) spot.remove()
}

/** Takes a map's element off the page, wherever it is, before the map is dropped. */
export function takeAway(el: HTMLDivElement): void {
  const spot = el.parentElement
  el.remove()
  if (spot && spot.parentElement === parking) spot.remove()
}
