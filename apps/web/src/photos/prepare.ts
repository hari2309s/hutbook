// Preparing a picked photo for a trip's story (D51), on the phone, with no
// library: when it was taken, read from the photo's own date, then a smaller
// copy and a thumbnail drawn afresh. Drawing it again leaves out everything
// hidden in the original: where it was taken, the camera, and the rest.

/** The kept copy's longest side, and the thumbnail's. */
export const FULL_PX = 1600
export const THUMB_PX = 480

export type PreparedPhoto = {
  full: Blob
  thumb: Blob
  width: number
  height: number
  /** When it was taken, as the camera wrote it ("2027-04-14T14:12"), or undefined if the photo didn't say. */
  takenAt?: string
}

export class UnreadablePhoto extends Error {}

/**
 * When a JPEG says it was taken: DateTimeOriginal, else DateTime, from its
 * EXIF block, as "YYYY-MM-DDTHH:MM" with no time zone (the camera's own
 * clock, which is the trip's local time). Undefined for anything else.
 */
export function exifTakenAt(bytes: Uint8Array): string | undefined {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (bytes.length < 4 || view.getUint16(0) !== 0xffd8) return undefined
  let at = 2
  while (at + 4 <= bytes.length) {
    if (bytes[at] !== 0xff) return undefined
    const marker = bytes[at + 1]!
    const length = view.getUint16(at + 2)
    // Start of scan: the picture itself follows, no more headers.
    if (marker === 0xda) return undefined
    if (marker === 0xe1 && at + 10 <= bytes.length && String.fromCharCode(...bytes.subarray(at + 4, at + 8)) === "Exif") return readTiff(view, at + 10, length - 8)
    at += 2 + length
  }
  return undefined
}

function readTiff(view: DataView, start: number, size: number): string | undefined {
  if (start + 8 > view.byteLength) return undefined
  const little = view.getUint16(start) === 0x4949
  const u16 = (o: number) => view.getUint16(start + o, little)
  const u32 = (o: number) => view.getUint32(start + o, little)
  const inside = (o: number, n: number) => o >= 0 && o + n <= size && start + o + n <= view.byteLength
  /** Each entry of an IFD: its tag and where its value is. */
  const entries = (ifd: number) => {
    const out = new Map<number, { type: number; count: number; at: number }>()
    if (!inside(ifd, 2)) return out
    const n = u16(ifd)
    for (let k = 0; k < n; k++) {
      const e = ifd + 2 + k * 12
      if (!inside(e, 12)) break
      out.set(u16(e), { type: u16(e + 2), count: u32(e + 4), at: e + 8 })
    }
    return out
  }
  const text = (e: { type: number; count: number; at: number } | undefined) => {
    if (!e || e.type !== 2 || e.count < 19) return undefined
    const o = e.count > 4 ? u32(e.at) : e.at
    if (!inside(o, 19)) return undefined
    let s = ""
    for (let k = 0; k < 19; k++) s += String.fromCharCode(view.getUint8(start + o + k))
    const m = /^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2})/.exec(s)
    return m && m[1] !== "0000" ? `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}` : undefined
  }
  const ifd0 = entries(u32(4))
  const exifAt = ifd0.get(0x8769)
  const exif = exifAt ? entries(u32(exifAt.at)) : new Map()
  return text(exif.get(0x9003)) ?? text(ifd0.get(0x0132))
}

/** Draws the picture again at most `px` on its longest side, as a JPEG. */
async function redraw(bitmap: ImageBitmap, px: number, quality: number): Promise<{ blob: Blob; width: number; height: number }> {
  const scale = Math.min(1, px / Math.max(bitmap.width, bitmap.height))
  const width = Math.max(1, Math.round(bitmap.width * scale))
  const height = Math.max(1, Math.round(bitmap.height * scale))
  const canvas = new OffscreenCanvas(width, height)
  const g = canvas.getContext("2d")
  if (!g) throw new UnreadablePhoto("This phone can’t make a copy of the photo.")
  g.imageSmoothingQuality = "high"
  g.drawImage(bitmap, 0, 0, width, height)
  return { blob: await canvas.convertToBlob({ type: "image/jpeg", quality }), width, height }
}

/** A picked photo, ready to keep: its date, a smaller copy and a thumbnail. Rejects with plain words if it can't be read. */
export async function preparePhoto(file: File): Promise<PreparedPhoto> {
  // The EXIF block is near the start: no need to read a whole large photo for it.
  const head = new Uint8Array(await file.slice(0, 256 * 1024).arrayBuffer())
  const takenAt = exifTakenAt(head)
  let bitmap: ImageBitmap
  try {
    // Turned the way the camera meant, so an upright photo stays upright.
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" })
  } catch {
    throw new UnreadablePhoto(`“${file.name}” can’t be read on this phone. Try a JPEG or PNG.`)
  }
  try {
    const full = await redraw(bitmap, FULL_PX, 0.85)
    const thumb = await redraw(bitmap, THUMB_PX, 0.8)
    return { full: full.blob, thumb: thumb.blob, width: full.width, height: full.height, ...(takenAt ? { takenAt } : {}) }
  } finally {
    bitmap.close()
  }
}
