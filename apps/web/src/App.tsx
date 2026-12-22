import { APP_NAME, TAGLINE } from "@hutbook/core"
import { ListView } from "./ListView.js"
import { PairPanel } from "./PairPanel.js"

export function App() {
  return (
    <main>
      <h1>{APP_NAME}</h1>
      <p>{TAGLINE}</p>
      <ListView />
      <PairPanel />
    </main>
  )
}
