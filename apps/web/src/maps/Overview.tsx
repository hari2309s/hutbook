import { lazy, Suspense } from "react"
import type { OverviewPlace } from "./OverviewMap.js"

// Loads the map code only when the overview is shown.
const OverviewMap = lazy(() => import("./OverviewMap.js"))

export function Overview(props: { places: OverviewPlace[]; stops?: [number, number][]; label: string; locate?: boolean }) {
  return (
    <Suspense fallback={<div className="overview" aria-hidden="true" />}>
      <OverviewMap {...props} />
    </Suspense>
  )
}
