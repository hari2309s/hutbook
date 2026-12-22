import type { ListItem } from "@hutbook/core"
import { useState } from "react"
import { useSharedList, type Device, type ListState } from "./sync/device.js"
import { useSavesPending } from "./sync/saving.js"

// Unstyled for now. Styling and Motion animations come in their own step.

export function ListView({ device }: { device: Device }) {
  const list = useSharedList(device)
  const saving = useSavesPending()
  const [error, setError] = useState<string>()

  // Every edit is saved before it resolves. A failed save rejects: say so,
  // never pretend it was kept.
  const save = (action: Promise<void>): Promise<boolean> =>
    action.then(
      () => {
        setError(undefined)
        return true
      },
      (err: unknown) => {
        setError(`Not saved: ${err instanceof Error ? err.message : String(err)}`)
        return false
      },
    )

  return (
    <section aria-label="Shared list">
      <h2>Shared list</h2>
      <AddForm onAdd={(text) => save(list.add(text))} />
      <p role="status" aria-label="Save status">
        {saving > 0 ? "Saving…" : ""}
      </p>
      {error && <p role="alert">{error}</p>}
      <ul aria-label="Items">
        {list.items.map((item, index) => (
          <Row key={item.id} item={item} index={index} count={list.items.length} list={list} save={save} />
        ))}
      </ul>
      {list.items.length === 0 && <p>Nothing on the list yet.</p>}

      {list.archived.length > 0 && (
        <details>
          <summary>Archived ({list.archived.length})</summary>
          <ul aria-label="Archived items">
            {list.archived.map((item) => (
              <li key={item.id}>
                {item.text}{" "}
                <button onClick={() => void save(list.restore(item.id))} aria-label={`Restore ${item.text}`}>
                  Restore
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}

      <p aria-label="People on this list">
        On this list:{" "}
        {Object.entries(list.members)
          .map(([id, m]) => (id === device.identity.deviceId ? `${m.name} (you)` : m.name))
          .join(", ") || "only you so far"}
      </p>
      <p>
        Version <code aria-label="List version">{list.version}</code>
      </p>
    </section>
  )
}

function AddForm({ onAdd }: { onAdd: (text: string) => Promise<boolean> }) {
  const [text, setText] = useState("")
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        const value = text.trim()
        if (!value) return
        // Clear at once so the next item can be typed; put it back if the save fails.
        setText("")
        void onAdd(value).then((ok) => ok || setText((current) => current || value))
      }}
    >
      <label>
        New item <input value={text} onChange={(e) => setText(e.target.value)} />
      </label>{" "}
      <button type="submit">Add</button>
    </form>
  )
}

function Row(props: {
  item: ListItem
  index: number
  count: number
  list: ListState
  save: (action: Promise<void>) => Promise<boolean>
}) {
  const { item, index, count, list, save } = props
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(item.text)

  if (editing) {
    return (
      <li>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            const value = draft.trim()
            if (value) void save(list.rename(item.id, value))
            setEditing(false)
          }}
        >
          <label>
            New name for {item.text}{" "}
            <input autoFocus value={draft} onChange={(e) => setDraft(e.target.value)} />
          </label>{" "}
          <button type="submit">Save</button> <button onClick={() => setEditing(false)}>Cancel</button>
        </form>
      </li>
    )
  }

  return (
    <li>
      <label>
        <input type="checkbox" checked={item.done} onChange={(e) => void save(list.toggle(item.id, e.target.checked))} />{" "}
        {item.text}
      </label>{" "}
      <button
        aria-label={`Rename ${item.text}`}
        onClick={() => {
          setDraft(item.text)
          setEditing(true)
        }}
      >
        Rename
      </button>{" "}
      <button aria-label={`Move ${item.text} up`} disabled={index === 0} onClick={() => void save(list.move(item.id, index - 1))}>
        Up
      </button>{" "}
      <button
        aria-label={`Move ${item.text} down`}
        disabled={index === count - 1}
        onClick={() => void save(list.move(item.id, index + 1))}
      >
        Down
      </button>{" "}
      <button aria-label={`Archive ${item.text}`} onClick={() => void save(list.archive(item.id))}>
        Archive
      </button>
    </li>
  )
}
