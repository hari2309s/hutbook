import { APP_NAME } from "@hutbook/core"
import { ALERT, BUTTON_SECONDARY } from "../ui/classes.js"
import { motion } from "motion/react"
import { useEffect, useRef, useState } from "react"
import { appear } from "../motion.js"
import { closeCamera, openCamera } from "../platform/camera.js"
import { codeFromQrBytes } from "./qrMatrix.js"

// Reads a connection code from the camera. Frames are checked only while this
// is on screen, at most eight times a second, and the camera switches off as
// soon as a code is read or the scanner closes. Where the browser has its own
// QR reader (BarcodeDetector) that looks for the code; jsQR, loaded only when
// it is needed, reads it otherwise, and whenever the browser's reader finds a
// code but can't hand back its exact bytes.

const MAX_WIDTH = 640
/** Milliseconds between two looks at the camera. */
const EVERY = 125

type Detector = { detect(source: HTMLVideoElement): Promise<{ rawValue: string }[]> }
type DetectorClass = { new (options: { formats: string[] }): Detector; getSupportedFormats(): Promise<string[]> }

/** The browser's own QR reader, if it has one that reads QR codes. */
async function browserReader(): Promise<Detector | undefined> {
  const BarcodeDetector = (globalThis as { BarcodeDetector?: DetectorClass }).BarcodeDetector
  if (!BarcodeDetector) return undefined
  try {
    return (await BarcodeDetector.getSupportedFormats()).includes("qr_code") ? new BarcodeDetector({ formats: ["qr_code"] }) : undefined
  } catch {
    return undefined
  }
}

/**
 * The code's bytes from the browser's reading of it, if each character can
 * only be one byte. Browsers turn the bytes into text in their own way, so
 * this is only a first try: a code that doesn't come out whole is read again
 * with jsQR.
 */
function bytesOf(text: string): Uint8Array | undefined {
  const bytes = new Uint8Array(text.length)
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i)
    if (c > 0xff) return undefined
    bytes[i] = c
  }
  return bytes
}

export function Scanner({ onCode, onCancel }: { onCode: (code: string) => void; onCancel: () => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const [error, setError] = useState<string>()
  const [hint, setHint] = useState("Point the camera at the other phone's code.")
  const done = useRef(onCode)
  done.current = onCode

  useEffect(() => {
    let stream: MediaStream | undefined
    let frame = 0
    let stopped = false
    let busy = false
    let lastLook = -Infinity
    let reader: Detector | undefined
    let jsQR: (typeof import("jsqr"))["default"] | undefined
    const canvas = document.createElement("canvas")
    const context = canvas.getContext("2d", { willReadFrequently: true })

    /** The code's bytes read by jsQR from the frame on screen now, if it finds one. */
    const readWithJsQR = async (v: HTMLVideoElement): Promise<ArrayLike<number> | undefined> => {
      jsQR ??= (await import("jsqr")).default
      if (stopped || !context) return undefined
      const scale = Math.min(1, MAX_WIDTH / v.videoWidth)
      canvas.width = Math.round(v.videoWidth * scale)
      canvas.height = Math.round(v.videoHeight * scale)
      context.drawImage(v, 0, 0, canvas.width, canvas.height)
      const image = context.getImageData(0, 0, canvas.width, canvas.height)
      return jsQR(image.data, image.width, image.height, { inversionAttempts: "dontInvert" })?.binaryData
    }

    const finish = (code: string) => {
      stopped = true
      closeCamera(stream)
      done.current(code)
    }

    /** One look at the camera. True once a code is read, or the scanner has closed. */
    const look = async (v: HTMLVideoElement): Promise<boolean> => {
      if (reader) {
        let found: { rawValue: string }[] = []
        try {
          found = await reader.detect(v)
        } catch {
          reader = undefined // It can't read this camera: jsQR from now on.
        }
        if (stopped) return true
        if (reader && found.length === 0) return false
        for (const f of found) {
          const bytes = bytesOf(f.rawValue)
          if (!bytes) continue
          try {
            finish(codeFromQrBytes(bytes))
            return true
          } catch {
            // Not whole, or not ours: jsQR has a look below.
          }
        }
      }
      const bytes = await readWithJsQR(v)
      if (stopped) return true
      if (!bytes) return false
      try {
        finish(codeFromQrBytes(bytes))
        return true
      } catch {
        // Only said once jsQR has the exact bytes: the browser's reading may have lost some.
        setHint(`That isn't a ${APP_NAME} code. Point the camera at the code in the app.`)
        return false
      }
    }

    const tick = (now: number) => {
      if (stopped) return
      frame = requestAnimationFrame(tick)
      const v = video.current
      // At most eight looks a second, and never two at once.
      if (busy || now - lastLook < EVERY || !v || v.readyState < v.HAVE_ENOUGH_DATA || v.videoWidth === 0) return
      lastLook = now
      busy = true
      look(v)
        .catch(() => false)
        .then((read) => {
          busy = false
          if (read) cancelAnimationFrame(frame)
        })
    }

    Promise.all([openCamera(), browserReader()]).then(
      async ([s, r]) => {
        if (stopped) return closeCamera(s)
        stream = s
        reader = r
        const v = video.current
        if (!v) return
        v.srcObject = s
        await v.play().catch(() => undefined)
        frame = requestAnimationFrame(tick)
      },
      (e: Error) => setError(e.message),
    )

    return () => {
      stopped = true
      cancelAnimationFrame(frame)
      closeCamera(stream)
    }
  }, [])

  return (
    <motion.div aria-label="Scanner" className="mt-3" {...appear}>
      {error ? (
        <p role="alert" className={ALERT}>
          {error}
        </p>
      ) : (
        <>
          <video ref={video} muted playsInline width={280} height={280} className="mx-auto mt-0 mb-2 block size-[216px] rounded border border-field-edge bg-ink object-cover" />
          <p className="text-center text-muted">
            {hint}
          </p>
        </>
      )}
      <button className={`${BUTTON_SECONDARY} mt-3`} onClick={onCancel}>
        Stop scanning
      </button>
    </motion.div>
  )
}
