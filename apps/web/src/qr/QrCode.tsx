import { useMemo } from "react"
import { qrMatrix } from "./qrMatrix.js"

/** A connection code as a QR code. Dark ink on white, with the required quiet border. */
export function QrCode({ code, label, size = 280 }: { code: string; label: string; size?: number }) {
  const matrix = useMemo(() => qrMatrix(code), [code])
  const path = useMemo(() => {
    let d = ""
    for (let y = 0; y < matrix.size; y++) {
      for (let x = 0; x < matrix.size; x++) {
        if (matrix.dark(x, y)) d += `M${x} ${y}h1v1h-1z`
      }
    }
    return d
  }, [matrix])

  return (
    <svg
      role="img"
      aria-label={label}
      data-qr-version={matrix.version}
      width={size}
      height={size}
      viewBox={`0 0 ${matrix.size} ${matrix.size}`}
      shapeRendering="crispEdges"
    >
      <rect width={matrix.size} height={matrix.size} fill="#fff" />
      <path d={path} fill="#14302A" />
    </svg>
  )
}
