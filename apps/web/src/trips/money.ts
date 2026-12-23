import { MAX_CENTS, type PersonId, type PlanDoc } from "@hutbook/core"

// Words and numbers for the money screens. Amounts stay integer cents until
// they are shown; typed amounts are read as text, never through floats.

/** "€20", or "€20.50" when there are cents. */
export function money(cents: number, currency = "EUR"): string {
  const whole = cents % 100 === 0
  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency,
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: whole ? 0 : 2,
  }).format(cents / 100)
}

/** For the table's euros column: "126", "126.50", "−126". */
export function amount(cents: number): string {
  const whole = cents % 100 === 0
  return new Intl.NumberFormat(undefined, { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: whole ? 0 : 2 })
    .format(cents / 100)
    .replace(/^-/, "−")
}

/** "12", "12.5", "12,50", "1 234.56" to cents. Null if it isn't an amount above zero. */
export function parseAmount(text: string): number | null {
  let s = text.replace(/[\s€']/g, "")
  if (!s) return null
  const lastSep = Math.max(s.lastIndexOf("."), s.lastIndexOf(","))
  let whole = s
  let frac = ""
  if (lastSep >= 0 && s.length - lastSep - 1 <= 2) {
    whole = s.slice(0, lastSep)
    frac = s.slice(lastSep + 1)
  }
  whole = whole.replace(/[.,]/g, "")
  if (!/^\d*$/.test(whole) || !/^\d{0,2}$/.test(frac) || (whole === "" && frac === "")) return null
  s = whole || "0"
  const cents = Number(s) * 100 + Number(frac.padEnd(2, "0") || "0")
  if (!Number.isSafeInteger(cents) || cents <= 0 || cents > MAX_CENTS) return null
  return cents
}

/** Everyone on the trip: you first, then others by name. */
export function tripPeople(plan: PlanDoc, me: PersonId): PersonId[] {
  const ids = new Set<PersonId>([me, ...Object.keys(plan.members)])
  for (const c of Object.values(plan.costs ?? {})) {
    ids.add(c.paidBy)
    for (const p of c.split) ids.add(p)
  }
  const others = [...ids].filter((p) => p !== me).sort((a, b) => nameOf(plan, a, me).localeCompare(nameOf(plan, b, me)) || (a < b ? -1 : 1))
  return [me, ...others]
}

/** "You" for this phone, else the name they gave. */
export function nameOf(plan: PlanDoc, id: PersonId, me: PersonId): string {
  if (id === me) return "You"
  return plan.members[id]?.name?.trim() || "Someone"
}

/** The same, inside a sentence: "you". */
export function nameIn(plan: PlanDoc, id: PersonId, me: PersonId): string {
  return id === me ? "you" : nameOf(plan, id, me)
}

export function listWords(parts: string[]): string {
  if (parts.length <= 1) return parts.join("")
  return `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`
}

const WAYS = ["", "", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"]
export function ways(n: number): string {
  return `${WAYS[n] ?? n} ways`
}
