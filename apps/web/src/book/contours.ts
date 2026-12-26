// Contour lines for the book's walk maps (D52), traced from a grid of heights
// read from Terrain Tiles. Marching squares: each line crosses a cell edge
// where the height there, read straight between the two corners, is the
// line's height. Nothing is smoothed: the lines are as fine as the grid.

export type Grid = {
  /** Heights in metres, row by row from the top. */
  values: Float32Array | number[]
  cols: number
  rows: number
  /** The grid's spacing in px, and where its first point is. */
  step: number
  x0: number
  y0: number
}

export type Contour = { level: number; major: boolean; lines: [number, number][][] }

/** A contour spacing that gives a readable number of lines over this rise. */
export function contourStep(low: number, high: number): number {
  const rise = high - low
  for (const step of [5, 10, 20, 25, 50, 100, 200, 250, 500]) if (rise / step <= 24) return step
  return 1000
}

/** Every fifth line is drawn darker, as on walking maps. */
const MAJOR_EVERY = 5

/** The contours of a grid, every `step` metres. */
export function traceContours(g: Grid, step: number): Contour[] {
  const { values: v, cols, rows } = g
  let low = Infinity
  let high = -Infinity
  for (let i = 0; i < cols * rows; i++) {
    const h = v[i]!
    if (Number.isFinite(h)) {
      low = Math.min(low, h)
      high = Math.max(high, h)
    }
  }
  if (!Number.isFinite(low) || high - low < step) return []
  const out: Contour[] = []
  const px = (c: number) => g.x0 + c * g.step
  const py = (r: number) => g.y0 + r * g.step
  for (let level = Math.ceil(low / step) * step; level <= high; level += step) {
    const segs: [number, number, number, number][] = []
    for (let r = 0; r + 1 < rows; r++) {
      for (let c = 0; c + 1 < cols; c++) {
        const a = v[r * cols + c]!
        const b = v[r * cols + c + 1]!
        const d = v[(r + 1) * cols + c]!
        const e = v[(r + 1) * cols + c + 1]!
        if (![a, b, d, e].every(Number.isFinite)) continue
        // Corners above the level, as four bits: top left, top right, bottom right, bottom left.
        const k = (a >= level ? 8 : 0) | (b >= level ? 4 : 0) | (e >= level ? 2 : 0) | (d >= level ? 1 : 0)
        if (k === 0 || k === 15) continue
        const t = (p: number, q: number) => (p === q ? 0.5 : (level - p) / (q - p))
        const top: [number, number] = [px(c + t(a, b)), py(r)]
        const right: [number, number] = [px(c + 1), py(r + t(b, e))]
        const bottom: [number, number] = [px(c + t(d, e)), py(r + 1)]
        const left: [number, number] = [px(c), py(r + t(a, d))]
        const add = (p: [number, number], q: [number, number]) => segs.push([p[0], p[1], q[0], q[1]])
        switch (k) {
          case 1:
          case 14:
            add(left, bottom)
            break
          case 2:
          case 13:
            add(bottom, right)
            break
          case 3:
          case 12:
            add(left, right)
            break
          case 4:
          case 11:
            add(top, right)
            break
          case 6:
          case 9:
            add(top, bottom)
            break
          case 7:
          case 8:
            add(left, top)
            break
          case 5:
          case 10: {
            // A saddle: the cell's middle decides which corners join.
            const mid = (a + b + d + e) / 4 >= level
            if ((k === 5) === mid) {
              add(left, top)
              add(bottom, right)
            } else {
              add(top, right)
              add(left, bottom)
            }
            break
          }
        }
      }
    }
    const lines = joinSegments(segs)
    if (lines.length) out.push({ level, major: Math.round(level / step) % MAJOR_EVERY === 0, lines })
  }
  return out
}

const key = (x: number, y: number) => `${Math.round(x * 100)},${Math.round(y * 100)}`

/** Joins segments that share ends into lines, so each contour is a few paths, not thousands of pieces. */
export function joinSegments(segs: [number, number, number, number][]): [number, number][][] {
  const ends = new Map<string, number[]>()
  const used = new Uint8Array(segs.length)
  segs.forEach((s, i) => {
    for (const k of [key(s[0], s[1]), key(s[2], s[3])]) (ends.get(k) ?? ends.set(k, []).get(k)!).push(i)
  })
  const next = (x: number, y: number): [number, number] | undefined => {
    for (const i of ends.get(key(x, y)) ?? []) {
      if (used[i]) continue
      used[i] = 1
      const s = segs[i]!
      return key(s[0], s[1]) === key(x, y) ? [s[2], s[3]] : [s[0], s[1]]
    }
    return undefined
  }
  const lines: [number, number][][] = []
  segs.forEach((s, i) => {
    if (used[i]) return
    used[i] = 1
    const line: [number, number][] = [
      [s[0], s[1]],
      [s[2], s[3]],
    ]
    for (let p = next(s[2], s[3]); p; p = next(p[0], p[1])) line.push(p)
    for (let p = next(s[0], s[1]); p; p = next(p[0], p[1])) line.unshift(p)
    lines.push(line)
  })
  return lines
}
