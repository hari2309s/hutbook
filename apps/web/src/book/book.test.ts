import { describe, expect, it } from "vitest"
import { traceContours } from "./contours.js"
import { clipLine, clipRing } from "./mapSvg.js"
import { paginateDay, paginateOverview } from "./paginate.js"
import { howManyFit, laterSheets, layoutPhotos, phonePairs, rowSplits, type RowPhoto } from "./photoRows.js"

const wide: RowPhoto = { aspect: 1.5, captionWidth: 120, authorWidth: 40 }
const tall: RowPhoto = { aspect: 0.75, captionWidth: 120, authorWidth: 40 }

describe("photo rows", () => {
  it("tries every way to cut the photos into rows, in order", () => {
    expect(rowSplits(3)).toEqual([[1, 1, 1], [1, 2], [2, 1], [3]])
    expect(rowSplits(5).every((r) => r.every((k) => k <= 4))).toBe(true)
  })

  it("keeps every photo, and fits the space", () => {
    const b = layoutPhotos([wide, tall, wide, wide], 688, 500)
    expect(b.rows.reduce((s, k) => s + k, 0)).toBe(4)
    expect(b.height).toBeLessThanOrEqual(500.5)
    expect(b.width).toBeGreaterThan(0)
    expect(b.width).toBeLessThanOrEqual(1)
  })

  it("puts two upright photos side by side rather than one above the other", () => {
    expect(layoutPhotos([tall, tall], 688, 900).rows).toEqual([2])
  })

  it("leaves photos for the next sheet when they'd be too small", () => {
    const many = Array.from({ length: 6 }, () => wide)
    expect(howManyFit(many, 688, 150)).toBeLessThan(6)
    expect(howManyFit(many, 688, 2000)).toBe(6)
  })

  it("shares later photos evenly, up to six a sheet", () => {
    expect(laterSheets(5)).toEqual([5])
    expect(laterSheets(7)).toEqual([4, 3])
    expect(laterSheets(12)).toEqual([6, 6])
    expect(laterSheets(0)).toEqual([])
  })

  it("pairs upright photos on a phone", () => {
    expect(phonePairs([1.5, 0.75, 0.75, 1.5, 0.75])).toEqual([false, true, true, false, false])
  })
})

describe("sheets", () => {
  const sizes = { head: 90, plan: [30, 30, 30], says: 60, walk: 0, map: 0 }

  it("keeps a day with a few photos on one sheet", () => {
    const sheets = paginateDay({ hike: false, photos: [wide, tall] }, sizes, 900, 688)
    expect(sheets).toHaveLength(1)
    expect(sheets[0]!.parts.map((p) => p.t)).toEqual(["head", "plan", "says", "photos"])
  })

  it("puts a hiking day's photos on their own sheet, with the date again", () => {
    const sheets = paginateDay({ hike: true, photos: [wide, wide] }, { ...sizes, walk: 500 }, 900, 688)
    expect(sheets).toHaveLength(2)
    expect(sheets[1]!.more).toBe(true)
    expect(sheets[1]!.parts.map((p) => p.t)).toEqual(["head", "photos"])
  })

  it("never splits a plan line, and carries the rest to the next sheet", () => {
    const sheets = paginateDay({ hike: false, photos: [] }, { ...sizes, plan: Array.from({ length: 40 }, () => 30), says: 0 }, 900, 688)
    expect(sheets.length).toBeGreaterThan(1)
    const lines = sheets.flatMap((s) => s.parts).filter((p) => p.t === "plan")
    expect(lines.reduce((n, p) => n + (p.t === "plan" ? p.to - p.from : 0), 0)).toBe(40)
  })

  it("lays every photo of a big day somewhere", () => {
    const photos = Array.from({ length: 11 }, (_, i) => (i % 3 ? wide : tall))
    const sheets = paginateDay({ hike: false, photos }, sizes, 900, 688)
    const placed = sheets.flatMap((s) => s.parts).reduce((n, p) => n + (p.t === "photos" ? p.to - p.from : 0), 0)
    expect(placed).toBe(11)
    for (const s of sheets) for (const p of s.parts) if (p.t === "photos") expect(p.to - p.from).toBeLessThanOrEqual(6)
  })

  it("carries a long list of days on to another sheet", () => {
    const sheets = paginateOverview({ title: 50, maps: 600, glance: Array.from({ length: 20 }, () => 36) }, 900)
    expect(sheets.length).toBe(2)
    expect(sheets[0]!.map((p) => p.t)).toEqual(["title", "maps", "glance"])
  })
})

describe("map drawing", () => {
  it("clips a ring to the box and keeps what's inside where it was", () => {
    const out = clipRing(
      [
        [-10, -10],
        [5, -10],
        [5, 5],
        [-10, 5],
      ],
      [0, 0, 10, 10],
    )
    expect(out).toContainEqual([5, 5])
    expect(out.every(([x, y]) => x >= 0 && y >= 0)).toBe(true)
  })

  it("clips a line into the runs inside the box", () => {
    const runs = clipLine(
      [
        [-5, 5],
        [5, 5],
        [15, 5],
        [5, 8],
      ],
      [0, 0, 10, 10],
    )
    expect(runs).toHaveLength(2)
    expect(runs[0]![0]).toEqual([0, 5])
  })

  it("traces a contour round a hill", () => {
    const n = 21
    const values = Array.from({ length: n * n }, (_, i) => 100.5 - Math.hypot((i % n) - 10, Math.floor(i / n) - 10) * 5)
    const c = traceContours({ values, cols: n, rows: n, step: 1, x0: 0, y0: 0 }, 20)
    const ring = c.find((x) => x.level === 80)!
    expect(ring.lines).toHaveLength(1)
    const line = ring.lines[0]!
    // A closed line round the top, about 4 cells from the middle all the way.
    expect(line[0]).toEqual(line[line.length - 1])
    for (const [x, y] of line) expect(Math.hypot(x - 10, y - 10)).toBeCloseTo(4, 0)
  })
})
