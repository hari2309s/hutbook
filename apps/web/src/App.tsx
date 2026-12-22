import { APP_NAME, TAGLINE } from "@hutbook/core"
import { useSyncExternalStore } from "react"
import { ListView } from "./ListView.js"
import { NameField } from "./NameField.js"
import { PairPanel } from "./PairPanel.js"
import { TestPage } from "./testPage/TestPage.js"
import { TripFilePanel } from "./TripFilePanel.js"
import { UpdateBanner } from "./UpdateBanner.js"
import { useDevice } from "./sync/device.js"

function useHash(): string {
  return useSyncExternalStore(
    (cb) => {
      addEventListener("hashchange", cb)
      return () => removeEventListener("hashchange", cb)
    },
    () => location.hash,
  )
}

export function App() {
  const opening = useDevice()
  const onTestPage = useHash() === "#test"
  return (
    <main>
      <h1>{APP_NAME}</h1>
      <p>{TAGLINE}</p>
      <UpdateBanner />
      {opening.state === "opening" && <p>Opening the list…</p>}
      {opening.state === "failed" && <p role="alert">This device could not open its storage: {opening.error}</p>}
      {opening.state === "open" && (
        <>
          {/* Hidden, not unmounted: leaving would otherwise close a live connection. */}
          <div hidden={onTestPage}>
            <NameField device={opening.value} />
            <ListView device={opening.value} />
            <PairPanel />
            <TripFilePanel />
            <p>
              <a href="#test">Test page</a>
            </p>
          </div>
          {onTestPage && <TestPage device={opening.value} />}
        </>
      )}
    </main>
  )
}
