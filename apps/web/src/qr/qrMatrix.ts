import { decodeDetails, detailsToText, detailsFromText, encodeDetails } from "@hutbook/webrtc"
import { encode } from "uqr"

// A QR code carries the connection code as raw bytes (byte mode), about a
// quarter smaller than the text form used for copy and paste. A typical code
// (80–90 bytes) fits a version 5 QR code; six IPv6 addresses (about 180 bytes)
// fit version 10 at medium error correction. Past MAX_QR_BYTES we would
// split across several QR codes; measured codes are far below it.
export const MAX_QR_BYTES = 400

export type QrMatrix = { size: number; version: number; dark: (x: number, y: number) => boolean }

/** The QR code for a text connection code. */
export function qrMatrix(code: string): QrMatrix {
  const bytes = encodeDetails(detailsFromText(code))
  if (bytes.length > MAX_QR_BYTES) throw new Error("This code is too long for one QR code")
  const { data, size, version } = encode([...bytes], { ecc: "M", border: 4 })
  return { size, version, dark: (x, y) => data[y]?.[x] === true }
}

/** Turns the bytes read from a QR code back into the text form. Throws if damaged. */
export function codeFromQrBytes(bytes: ArrayLike<number>): string {
  return detailsToText(decodeDetails(Uint8Array.from(bytes)))
}

/** Renders the matrix as RGBA pixels, `scale` pixels per module. For tests. */
export function qrPixels(m: QrMatrix, scale: number): { data: Uint8ClampedArray; width: number; height: number } {
  const width = m.size * scale
  const data = new Uint8ClampedArray(width * width * 4)
  for (let y = 0; y < width; y++) {
    for (let x = 0; x < width; x++) {
      const v = m.dark(Math.floor(x / scale), Math.floor(y / scale)) ? 0 : 255
      const i = (y * width + x) * 4
      data[i] = data[i + 1] = data[i + 2] = v
      data[i + 3] = 255
    }
  }
  return { data, width, height: width }
}
