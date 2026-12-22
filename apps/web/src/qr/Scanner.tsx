import { APP_NAME } from "@hutbook/core"
import jsQR from "jsqr"
import { motion } from "motion/react"
import { useEffect, useRef, useState } from "react"
import { appear } from "../motion.js"
import { closeCamera, openCamera } from "../platform/camera.js"
import { codeFromQrBytes } from "./qrMatrix.js"

// Reads a connection code from the camera. Frames are checked only while this
// is on screen, and the camera switches off as soon as a code is read or the
// scanner closes.

const MAX_WIDTH = 640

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
    const canvas = document.createElement("canvas")
    const context = canvas.getContext("2d", { willReadFrequently: true })

    const tick = () => {
      if (stopped) return
      const v = video.current
      if (v && context && v.readyState >= v.HAVE_ENOUGH_DATA && v.videoWidth > 0) {
        const scale = Math.min(1, MAX_WIDTH / v.videoWidth)
        canvas.width = Math.round(v.videoWidth * scale)
        canvas.height = Math.round(v.videoHeight * scale)
        context.drawImage(v, 0, 0, canvas.width, canvas.height)
        const image = context.getImageData(0, 0, canvas.width, canvas.height)
        const found = jsQR(image.data, image.width, image.height, { inversionAttempts: "dontInvert" })
        if (found) {
          try {
            const code = codeFromQrBytes(found.binaryData)
            stopped = true
            closeCamera(stream)
            done.current(code)
            return
          } catch {
            setHint(`That isn't a ${APP_NAME} code. Point the camera at the code in the app.`)
          }
        }
      }
      frame = requestAnimationFrame(tick)
    }

    openCamera().then(
      async (s) => {
        if (stopped) return closeCamera(s)
        stream = s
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
    <motion.div aria-label="Scanner" className="scanner" {...appear}>
      {error ? (
        <p role="alert" className="alert">
          {error}
        </p>
      ) : (
        <>
          <video ref={video} muted playsInline width={280} height={280} />
          <p className="muted" style={{ textAlign: "center", margin: 0 }}>
            {hint}
          </p>
        </>
      )}
      <button className="button secondary" style={{ marginTop: 12 }} onClick={onCancel}>
        Stop scanning
      </button>
    </motion.div>
  )
}
