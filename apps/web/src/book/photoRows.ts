// Photos on a sheet of the book (D52, from the designs' rules): in the order
// they were taken, never cropped, each row one height, and the rows chosen to
// make the photos as large as the space allows. Every row has the same width,
// so the block lines up on the left; if the rows at full width are too tall
// for the space, all of them shrink together.

export type RowPhoto = {
  /** Width over height. */
  aspect: number
  /** The caption's and the author's lines, as one line each at their natural width in px. */
  captionWidth: number
  authorWidth: number
}

export type PhotoBlock = {
  /** How many photos in each row, in order. */
  rows: number[]
  /** The rows' width as a share of the space, 0 to 1. */
  width: number
  /** The block's height in px, captions included. */
  height: number
  /** The smallest photo's height in px. */
  smallest: number
}

export const GAP = 14
/** A caption line: 14 px at 1.35, and 7 px above the first. */
const LINE = 18.9
const CAPTION_TOP = 7
/** At most this many photos in one row. */
const MOST_IN_ROW = 4

/** The heights of the captions under a row whose photos are `widths` px wide: the tallest one. */
function captionHeight(photos: RowPhoto[], widths: number[]): number {
  let most = 0
  photos.forEach((p, i) => {
    const w = Math.max(1, widths[i]!)
    const lines = (p.captionWidth > 0 ? Math.ceil(p.captionWidth / w) : 0) + (p.authorWidth > 0 ? Math.ceil(p.authorWidth / w) : 0)
    most = Math.max(most, lines)
  })
  return most > 0 ? CAPTION_TOP + most * LINE : 0
}

/** Every way to cut `n` photos into rows of consecutive photos, at most MOST_IN_ROW each. */
export function rowSplits(n: number): number[][] {
  if (n === 0) return [[]]
  const out: number[][] = []
  for (let first = 1; first <= Math.min(MOST_IN_ROW, n); first++) for (const rest of rowSplits(n - first)) out.push([first, ...rest])
  return out
}

/** The block for one way of cutting the photos into rows, shrunk to fit `space` px high. */
function blockFor(photos: RowPhoto[], rows: number[], width: number, space: number): PhotoBlock {
  const groups: RowPhoto[][] = []
  let at = 0
  for (const k of rows) {
    groups.push(photos.slice(at, at + k))
    at += k
  }
  const heightAt = (share: number) => {
    let total = GAP * (groups.length - 1)
    let smallest = Infinity
    for (const g of groups) {
      const sum = g.reduce((s, p) => s + p.aspect, 0)
      const h = Math.max(0, (share * width - GAP * (g.length - 1)) / sum)
      total += h + captionHeight(g, g.map((p) => h * p.aspect))
      smallest = Math.min(smallest, h)
    }
    return { total, smallest }
  }
  // The height grows with the width: find the widest share that fits.
  let lo = 0.05
  let hi = 1
  if (heightAt(hi).total > space) {
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2
      if (heightAt(mid).total > space) hi = mid
      else lo = mid
    }
  } else lo = hi
  const { total, smallest } = heightAt(lo)
  return { rows, width: lo, height: total, smallest }
}

/** The smallest photo's area and all the photos' area in a block, to compare ways of cutting them. */
function areasOf(photos: RowPhoto[], b: PhotoBlock, width: number): { least: number; total: number } {
  let at = 0
  let least = Infinity
  let total = 0
  for (const k of b.rows) {
    const g = photos.slice(at, at + k)
    at += k
    const sum = g.reduce((s, p) => s + p.aspect, 0)
    const h = (b.width * width - GAP * (k - 1)) / sum
    for (const p of g) least = Math.min(least, h * h * p.aspect)
    total += h * h * sum
  }
  return { least, total }
}

/**
 * The rows that make the photos largest in a space `width` px wide and
 * `space` px high: the smallest photo as large as it can be, so no photo is
 * a stamp beside the others, then all of them together.
 */
export function layoutPhotos(photos: RowPhoto[], width: number, space: number): PhotoBlock {
  if (photos.length === 0) return { rows: [], width: 0, height: 0, smallest: Infinity }
  let best: PhotoBlock | undefined
  let bestScore = { least: -1, total: -1 }
  for (const rows of rowSplits(photos.length)) {
    const b = blockFor(photos, rows, width, space)
    if (b.height > space + 0.5) continue
    const score = areasOf(photos, b, width)
    const better = score.least > bestScore.least * 1.02 || (score.least >= bestScore.least * 0.98 && score.total > bestScore.total)
    if (better) {
      best = b
      bestScore = score
    }
  }
  // Nothing fits even at the smallest: one per row, as small as it goes.
  return best ?? blockFor(photos, photos.map(() => 1), width, space)
}

/** The smallest a photo may be on paper and still be worth looking at, in px (about 40 mm). */
export const READABLE = 150

/** The most photos that fit in `space` at a readable size, from the first, up to `most`. */
export function howManyFit(photos: RowPhoto[], width: number, space: number, most = photos.length): number {
  for (let n = Math.min(most, photos.length); n > 0; n--) {
    const b = layoutPhotos(photos.slice(0, n), width, space)
    if (b.height <= space + 0.5 && b.smallest >= READABLE) return n
  }
  return 0
}

/**
 * For a phone, where each photo has the full width: which photos are
 * upright and sit beside the next upright one, as a pair (the designs'
 * "half" photos). Returns true for each photo that is half a pair.
 */
export function phonePairs(aspects: number[]): boolean[] {
  const half = aspects.map(() => false)
  for (let i = 0; i + 1 < aspects.length; i++) {
    if (!half[i] && aspects[i]! < 1 && aspects[i + 1]! < 1) {
      half[i] = true
      half[i + 1] = true
      i++
    }
  }
  return half
}

/**
 * How a day's photos go on its sheets after the first (designs' rules): up to
 * six on each further sheet, shared evenly. Eight photos with three on the
 * first sheet leave five, on one more sheet.
 */
export function laterSheets(left: number): number[] {
  if (left <= 0) return []
  const sheets = Math.ceil(left / 6)
  const out: number[] = []
  for (let i = 0; i < sheets; i++) out.push(Math.floor(left / sheets) + (i < left % sheets ? 1 : 0))
  return out
}
