import { APP_NAME, TAGLINE } from "@hutbook/core"
import { ListView } from "./ListView.js"
import { NameField } from "./NameField.js"
import { PairPanel } from "./PairPanel.js"
import { TripFilePanel } from "./TripFilePanel.js"
import { UpdateBanner } from "./UpdateBanner.js"
import { useDevice } from "./sync/device.js"

export function App() {
  const opening = useDevice()
  return (
    <main>
      <h1>{APP_NAME}</h1>
      <p>{TAGLINE}</p>
      <UpdateBanner />
      {opening.state === "opening" && <p>Opening the list…</p>}
      {opening.state === "failed" && (
        <p role="alert">This device could not open its storage: {opening.error}</p>
      )}
      {opening.state === "open" && (
        <>
          <NameField device={opening.value} />
          <ListView device={opening.value} />
          <PairPanel />
          <TripFilePanel />
        </>
      )}
    </main>
  )
}
