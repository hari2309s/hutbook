import { APP_NAME, TAGLINE } from "@hutbook/core"
import { useState } from "react"
import { PairPanel } from "./PairPanel.js"
import { useSharedList } from "./sync/device.js"

export function App() {
  return (
    <main>
      <h1>{APP_NAME}</h1>
      <p>{TAGLINE}</p>
      <SharedList />
      <PairPanel />
    </main>
  )
}

function SharedList() {
  const list = useSharedList()
  const [text, setText] = useState("")
  const [error, setError] = useState<string>()

  if (!list) return <p>Opening the list…</p>

  const add = async (e: React.FormEvent) => {
    e.preventDefault()
    const value = text.trim()
    if (!value) return
    try {
      await list.add(value)
      setText("")
      setError(undefined)
    } catch (err) {
      // A failed save rejects; say so rather than pretend it was kept.
      setError(`Not saved: ${err instanceof Error ? err.message : String(err)}`)
    }
  }

  return (
    <section aria-label="Shared list">
      <h2>Shared list</h2>
      <form onSubmit={add}>
        <label>
          New item <input value={text} onChange={(e) => setText(e.target.value)} />
        </label>{" "}
        <button type="submit">Add</button>
      </form>
      {error && <p role="alert">{error}</p>}
      <ul aria-label="Items">
        {list.items.map((item) => (
          <li key={item.id}>
            <label>
              <input
                type="checkbox"
                checked={item.done}
                onChange={(e) => void list.toggle(item.id, e.target.checked)}
              />{" "}
              {item.text}
            </label>
          </li>
        ))}
      </ul>
      <p>
        Version <code aria-label="List version">{list.version}</code>
      </p>
    </section>
  )
}
