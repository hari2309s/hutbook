import { detailsToText } from "@hutbook/webrtc"
import { expect, test } from "@playwright/test"
import { writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { qrMatrix, qrPixels } from "../src/qr/qrMatrix.js"
import { go } from "./helpers.js"

// Chromium can use a video file as its camera. This one shows a start code as
// a QR code, so the whole scanning path runs: camera, frame capture, decoding,
// then making the reply code. Chromium only; WebKit has no fake camera.

const START_CODE = detailsToText({
  role: "offer",
  setup: "actpass",
  mid: "0",
  ufrag: "Xq3v",
  pwd: "N2wY0pZbLm8sQkV7rTe4hJcF",
  fingerprint: Uint8Array.from({ length: 32 }, (_, i) => (i * 37) & 0xff),
  candidates: [{ address: "192.0.2.10", port: 54321 }],
})

function writeCameraVideo(): string {
  const size = 480
  const { data, width } = qrPixels(qrMatrix(START_CODE), 8)
  const offset = Math.floor((size - width) / 2)
  const y = new Uint8Array(size * size).fill(255)
  for (let row = 0; row < width; row++) {
    for (let col = 0; col < width; col++) {
      y[(row + offset) * size + col + offset] = data[(row * width + col) * 4]!
    }
  }
  const chroma = new Uint8Array((size / 2) * (size / 2) * 2).fill(128)
  const frame = Buffer.concat([Buffer.from("FRAME\n"), y, chroma])
  const file = join(tmpdir(), `hutbook-qr-camera-${process.pid}.y4m`)
  writeFileSync(file, Buffer.concat([Buffer.from(`YUV4MPEG2 W${size} H${size} F10:1 Ip A1:1 C420jpeg\n`), frame, frame]))
  return file
}

test.skip(({ browserName }) => browserName !== "chromium", "Fake camera is Chromium only")

test.use({
  permissions: ["camera"],
  launchOptions: {
    args: [
      "--use-fake-device-for-media-stream",
      "--use-fake-ui-for-media-stream",
      `--use-file-for-fake-video-capture=${writeCameraVideo()}`,
    ],
  },
})

test("joining by scanning a QR code makes a reply code", async ({ page }) => {
  await page.goto("/#list")
  await go(page, "Sync")
  await page.getByRole("button", { name: "Join" }).click()
  await expect(page.getByRole("img", { name: "Your reply code as a QR code" })).toBeVisible({ timeout: 20_000 })
  await expect(page.getByLabel("Scanner")).toHaveCount(0) // camera closed after reading
})
