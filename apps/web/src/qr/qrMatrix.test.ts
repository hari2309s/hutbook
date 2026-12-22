import { detailsFromText, detailsToText, type ConnectionDetails } from "@hutbook/webrtc"
import jsQR from "jsqr"
import { describe, expect, it } from "vitest"
import { codeFromQrBytes, qrMatrix, qrPixels } from "./qrMatrix.js"

const fingerprint = Uint8Array.from({ length: 32 }, (_, i) => (i * 37) & 0xff)

function code(candidates: ConnectionDetails["candidates"]): string {
  return detailsToText({
    role: "offer",
    setup: "actpass",
    mid: "0",
    ufrag: "Xq3v",
    pwd: "N2wY0pZbLm8sQkV7rTe4hJcF",
    fingerprint,
    candidates,
  })
}

describe("connection code as a QR code", () => {
  const cases = {
    "one hidden address": code([{ address: "0f3c1a2b-4d5e-4f60-8172-93a4b5c6d7e8.local", port: 54321 }]),
    "IPv4 and IPv6": code([
      { address: "172.20.10.2", port: 62040 },
      { address: "fe80::1c2b:3d4e:5f60:7182", port: 62041 },
    ]),
    "six addresses": code(
      Array.from({ length: 6 }, (_, i) => ({ address: `2001:db8::${i + 1}`, port: 50000 + i })),
    ),
  }

  for (const [name, text] of Object.entries(cases)) {
    it(`reads back exactly: ${name} (${text.length} characters)`, () => {
      const matrix = qrMatrix(text)
      expect(matrix.version).toBeLessThanOrEqual(10)
      const { data, width, height } = qrPixels(matrix, 4)
      const read = jsQR(data, width, height)
      expect(read).not.toBeNull()
      const back = codeFromQrBytes(read!.binaryData)
      expect(back).toBe(text)
      expect(detailsFromText(back)).toEqual(detailsFromText(text))
    })
  }

  it("rejects damaged bytes from a QR code", () => {
    expect(() => codeFromQrBytes([1, 2, 3, 4, 5])).toThrow(/damaged|cut short/)
  })

  it("prints the sizes, for the record", () => {
    for (const [name, text] of Object.entries(cases)) {
      const m = qrMatrix(text)
      console.log(`${name}: ${text.length} characters as text, QR version ${m.version} (${m.size - 8} modules)`)
    }
  })
})
