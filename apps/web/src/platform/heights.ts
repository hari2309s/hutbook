import type { TrackPoint } from "@hutbook/core"
import { deviceWord } from "../deviceWord.js"

// Heights along a track, from Terrain Tiles (Mapzen's elevation data on AWS,
// in the Terrarium format). Asked only through our own address, `/heights/`,
// which Vercel passes on, so AWS sees our server, not the phone (like the map
// tiles, D14). Done once while online, when a track is loaded: only the
// heights along the track are kept, so the profile works offline.

export const HEIGHTS_SOURCE = "Terrain Tiles (Mapzen and its sources, on AWS)"
const ZOOM = 12
const MAX_TILES = 120

export class TooFar extends Error {}

function tileOf(p: TrackPoint): { x: number; y: number; px: number; py: number } {
  const n = 2 ** ZOOM
  const x = ((p.lon + 180) / 360) * n
  const lat = (p.lat * Math.PI) / 180
  const y = ((1 - Math.log(Math.tan(lat) + 1 / Math.cos(lat)) / Math.PI) / 2) * n
  return { x: Math.floor(x), y: Math.floor(y), px: Math.min(255, Math.floor((x % 1) * 256)), py: Math.min(255, Math.floor((y % 1) * 256)) }
}

async function readTile(x: number, y: number): Promise<ImageData> {
  const r = await fetch(`/heights/${ZOOM}/${x}/${y}.png`)
  if (!r.ok) throw new Error(`The height data didn’t come (${r.status}).`)
  const bitmap = await createImageBitmap(await r.blob())
  const canvas = new OffscreenCanvas(256, 256)
  const ctx = canvas.getContext("2d", { willReadFrequently: true })
  if (!ctx) throw new Error(`This ${deviceWord()} can’t read the height data.`)
  ctx.drawImage(bitmap, 0, 0)
  return ctx.getImageData(0, 0, 256, 256)
}

/** The height in metres at each point, read from the nearest pixel of the elevation data. */
export async function heightsAlong(points: TrackPoint[]): Promise<number[]> {
  const where = points.map(tileOf)
  const keys = [...new Set(where.map((t) => `${t.x}/${t.y}`))]
  if (keys.length > MAX_TILES) throw new TooFar("This track is too long to read heights for in one go.")
  const tiles = new Map<string, ImageData>()
  for (const k of keys) {
    const [x, y] = k.split("/").map(Number)
    tiles.set(k, await readTile(x!, y!))
  }
  return where.map((t) => {
    const img = tiles.get(`${t.x}/${t.y}`)!
    const i = (t.py * 256 + t.px) * 4
    // Terrarium: metres = red × 256 + green + blue / 256 − 32768.
    return Math.round(img.data[i]! * 256 + img.data[i + 1]! + img.data[i + 2]! / 256 - 32768)
  })
}
