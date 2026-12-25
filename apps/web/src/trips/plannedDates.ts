// Days picked on the calendar, handed to "Plan a trip" (D45). Kept in memory
// only: the new trip's form reads them once, when it opens.

export type PlannedDates = { start: string; end: string }

let planned: PlannedDates | null = null

/** Sets the days the next new trip starts with. */
export function planWith(dates: PlannedDates | null) {
  planned = dates
}

/** The days handed over, if any. Read on opening; `clearPlanned` once shown. */
export function plannedDates(): PlannedDates | null {
  return planned
}

export function clearPlanned() {
  planned = null
}
