import { planClockParts } from "./format.js"

/**
 * A planned time in a narrow column (designs 03 and tablet 12): the time
 * large, and "AM" or "PM" small underneath where this phone uses them.
 */
export function PlanTime({ local }: { local: string }) {
  const { time, period } = planClockParts(local)
  return (
    <>
      {time}
      {period && <span className="block text-14 leading-[1.2]">{period}</span>}
    </>
  )
}
