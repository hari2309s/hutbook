import { deviceWord } from "../deviceWord.js"

// Height tiles for the book's contour lines (D52): Terrain Tiles, in the
// Terrarium format, asked only through our own address, `/heights/`, so AWS
// sees our server, not the phone (as for heights along a track, heights.ts).
// Each tile is kept on this phone once it has come, so a book made again
// with no signal still has its contours. They are only heights, nothing
// about the trip, and never go into a trip.

export const HEIGHT_CACHE = "hutbook-height-tiles-v1"
const CACHE = HEIGHT_CACHE

async function cached(url: string): Promise<Blob | undefined> {
  if (typeof caches === "undefined") return undefined
  try {
    const hit = await (await caches.open(CACHE)).match(url)
    return hit ? await hit.blob() : undefined
  } catch {
    return undefined
  }
}

async function keep(url: string, r: Response): Promise<void> {
  if (typeof caches === "undefined") return
  try {
    await (await caches.open(CACHE)).put(url, r)
  } catch {
    // Not kept (storage full or refused): the next book asks again.
  }
}

/**
 * One tile's heights in metres, 256 by 256, row by row: from this phone if
 * it was kept, otherwise asked for and kept. Undefined if it isn't on this
 * phone and can't come now (no signal): the map then has no contours there.
 */
export async function heightTile(z: number, x: number, y: number): Promise<Float32Array | undefined> {
  const url = `/heights/${z}/${x}/${y}.png`
  let blob = await cached(url)
  if (!blob) {
    let r: Response
    try {
      r = await fetch(url)
    } catch {
      return undefined
    }
    if (!r.ok) return undefined
    blob = await r.clone().blob()
    await keep(url, r)
  }
  const bitmap = await createImageBitmap(blob)
  const canvas = new OffscreenCanvas(256, 256)
  const ctx = canvas.getContext("2d", { willReadFrequently: true })
  if (!ctx) throw new Error(`This ${deviceWord()} can’t read the height data.`)
  ctx.drawImage(bitmap, 0, 0)
  bitmap.close()
  const px = ctx.getImageData(0, 0, 256, 256).data
  const out = new Float32Array(256 * 256)
  // Terrarium: metres = red × 256 + green + blue / 256 − 32768.
  for (let i = 0; i < out.length; i++) out[i] = px[i * 4]! * 256 + px[i * 4 + 1]! + px[i * 4 + 2]! / 256 - 32768
  return out
}
