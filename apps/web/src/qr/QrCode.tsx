import { useMemo } from "react"
import { qrMatrix } from "./qrMatrix.js"

/**
 * A connection code as a QR code. Dark ink on white, with the required quiet
 * border. 216 px as in design/05-Sync; codes with many addresses grow, so
 * each square stays big enough for a phone camera.
 */
export function QrCode({ code, label }: { code: string; label: string }) {
  const matrix = useMemo(() => qrMatrix(code), [code])
  const size = matrix.version <= 6 ? 216 : 264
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
      className="mx-auto mt-3.5 mb-0 block rounded border border-field-edge"
      aria-label={label}
      data-qr-version={matrix.version}
      width={size}
      height={size}
      viewBox={`0 0 ${matrix.size} ${matrix.size}`}
      shapeRendering="crispEdges"
    >
      <rect width={matrix.size} height={matrix.size} fill="#fff" />
      <path d={path} fill="#24282D" />
    </svg>
  )
}
