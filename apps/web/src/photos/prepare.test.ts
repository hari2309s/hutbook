import { describe, expect, it } from "vitest"
import { exifTakenAt } from "./prepare.js"

/** A JPEG's start with one EXIF block holding DateTime (0x0132), as a camera writes it. */
function withDate(date: string, littleEndian = false): Uint8Array {
  const tiff = new DataView(new ArrayBuffer(46))
  const le = littleEndian
  tiff.setUint8(0, le ? 0x49 : 0x4d)
  tiff.setUint8(1, le ? 0x49 : 0x4d)
  tiff.setUint16(2, 0x2a, le)
  tiff.setUint32(4, 8, le)
  tiff.setUint16(8, 1, le)
  tiff.setUint16(10, 0x0132, le)
  tiff.setUint16(12, 2, le)
  tiff.setUint32(14, 20, le)
  tiff.setUint32(18, 26, le)
  tiff.setUint32(22, 0, le)
  for (const [i, c] of [...`${date}\0`].entries()) tiff.setUint8(26 + i, c.charCodeAt(0))
  const head = [0xff, 0xd8, 0xff, 0xe1, 0, 2 + 6 + 46, ..."Exif".split("").map((c) => c.charCodeAt(0)), 0, 0]
  return new Uint8Array([...head, ...new Uint8Array(tiff.buffer), 0xff, 0xda, 0, 2])
}

describe("when a photo was taken", () => {
  it("reads the camera's date, either byte order", () => {
    expect(exifTakenAt(withDate("2027:04:14 14:12:00"))).toBe("2027-04-14T14:12")
    expect(exifTakenAt(withDate("2027:04:14 14:12:00", true))).toBe("2027-04-14T14:12")
  })

  it("says nothing for a photo with no date, or that isn't a JPEG", () => {
    expect(exifTakenAt(new Uint8Array([0xff, 0xd8, 0xff, 0xda, 0, 2]))).toBeUndefined()
    expect(exifTakenAt(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toBeUndefined()
    expect(exifTakenAt(new Uint8Array([]))).toBeUndefined()
  })

  it("ignores a date the camera never set", () => {
    expect(exifTakenAt(withDate("0000:00:00 00:00:00"))).toBeUndefined()
  })
})
