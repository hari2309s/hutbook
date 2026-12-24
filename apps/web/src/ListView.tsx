import { words } from "./errorWords.js"
import type { ListItem } from "@hutbook/core"
import { AnimatePresence, Reorder, motion, useDragControls } from "motion/react"
import { useEffect, useRef, useState } from "react"
import { appear, expand, quick, settle } from "./motion.js"
import { useSharedList, type Device, type ListState } from "./sync/device.js"
import { useSavesPending } from "./sync/saving.js"
import { usePalette } from "./platform/theme.js"

type Save = (action: Promise<void>) => Promise<boolean>

export function ListView({ device }: { device: Device }) {
  const list = useSharedList(device)
  const saving = useSavesPending()
  const [error, setError] = useState<string>()
  const [open, setOpen] = useState<string>()

  // Every edit is saved before it resolves. A failed save rejects: say so,
  // never pretend it was kept.
  const save: Save = (action) =>
    action.then(
      () => {
        setError(undefined)
        return true
      },
      (err: unknown) => {
        setError(`Not saved: ${words(err)}`)
        return false
      },
    )

  const done = list.items.filter((i) => i.done).length
  const people = Object.entries(list.members)
    .map(([id, m]) => (id === device.identity.deviceId ? `${m.name} (you)` : m.name))
    .join(", ")

  return (
    <section aria-label="Shared list">
      {/* As in design/12-Packing: the count is the title, the list's name below it. */}
      <h2 className="title">{list.items.length === 0 ? "Nothing on the list yet" : `${done} of ${list.items.length} ticked`}</h2>
      <p className="subtitle">Shared list</p>

      <Items list={list} save={save} open={open} setOpen={setOpen} />
      {list.items.length === 0 && <p className="empty">Add the first thing below. It works without internet.</p>}

      <AddForm onAdd={(text) => save(list.add(text))} />
      <p role="status" aria-label="Save status" className="saving">
        {saving > 0 ? "Saving…" : ""}
      </p>
      <AnimatePresence>
        {error && (
          <motion.p role="alert" className="alert" {...appear}>
            {error}
          </motion.p>
        )}
      </AnimatePresence>

      {list.archived.length > 0 && (
        <details className="archived">
          <summary>Archived ({list.archived.length})</summary>
          <ul aria-label="Archived items" className="rows">
            <AnimatePresence initial={false}>
              {list.archived.map((item) => (
                <motion.li key={item.id} className="row" {...expand}>
                  <span className="row-name">{item.text}</span>
                  <button className="text-button" onClick={() => void save(list.restore(item.id))} aria-label={`Restore ${item.text}`}>
                    Restore
                  </button>
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>
        </details>
      )}

      <p className="meta" aria-label="People on this list">
        On this list: {people || "only you so far"}
      </p>
      <p className="meta">
        List version <code aria-label="List version">{list.version}</code>
      </p>
      <p className="footer-note">Works offline. Ticks reach the other phone when you next sync.</p>
    </section>
  )
}

function Items(props: { list: ListState; save: Save; open: string | undefined; setOpen: (id: string | undefined) => void }) {
  const { list, save, open, setOpen } = props
  // While dragging, the order lives here; it is saved once, when the drag ends.
  const [order, setOrder] = useState(list.items)
  const dragging = useRef(false)
  useEffect(() => {
    if (!dragging.current) setOrder(list.items)
  }, [list.items])

  const commit = (id: string) => {
    dragging.current = false
    const to = order.findIndex((i) => i.id === id)
    const from = list.items.findIndex((i) => i.id === id)
    if (to >= 0 && to !== from) void save(list.move(id, to))
    else setOrder(list.items)
  }

  return (
    <Reorder.Group as="ul" axis="y" values={order} onReorder={setOrder} className="items" aria-label="Items">
      <AnimatePresence initial={false}>
        {order.map((item, index) => (
          <Row
            key={item.id}
            item={item}
            index={index}
            count={order.length}
            list={list}
            save={save}
            open={open === item.id}
            onToggleOpen={() => setOpen(open === item.id ? undefined : item.id)}
            onDragStart={() => (dragging.current = true)}
            onDragEnd={() => commit(item.id)}
          />
        ))}
      </AnimatePresence>
    </Reorder.Group>
  )
}

function AddForm({ onAdd }: { onAdd: (text: string) => Promise<boolean> }) {
  const [text, setText] = useState("")
  return (
    <form
      className="inline-form add-form"
      onSubmit={(e) => {
        e.preventDefault()
        const value = text.trim()
        if (!value) return
        // Clear at once so the next item can be typed; put it back if the save fails.
        setText("")
        void onAdd(value).then((ok) => ok || setText((current) => current || value))
      }}
    >
      <label className="field">
        <span className="field-label">New item</span>
        <input id="new-item" className="input" value={text} onChange={(e) => setText(e.target.value)} enterKeyHint="done" />
      </label>
      <button type="submit" className="add-button">
        Add
      </button>
    </form>
  )
}

function Row(props: {
  item: ListItem
  index: number
  count: number
  list: ListState
  save: Save
  open: boolean
  onToggleOpen: () => void
  onDragStart: () => void
  onDragEnd: () => void
}) {
  const { item, index, count, list, save, open } = props
  const controls = useDragControls()
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(item.text)
  // Show the tap at once. "Saving…" shows until it is stored; a failed save
  // puts the box back and shows why.
  const [ticking, setTicking] = useState<boolean>()
  const done = ticking ?? item.done
  const tick = (value: boolean) => {
    setTicking(value)
    void save(list.toggle(item.id, value)).finally(() => setTicking(undefined))
  }

  return (
    <Reorder.Item
      value={item}
      dragListener={false}
      dragControls={controls}
      onDragStart={props.onDragStart}
      onDragEnd={props.onDragEnd}
      className="item"
      initial={{ opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: "auto" }}
      exit={{ opacity: 0, height: 0 }}
      transition={settle}
      style={{ position: "relative" }}
    >
      <div className="item-row">
        <label className="check">
          <span className="tick">
            <input type="checkbox" checked={done} onChange={(e) => tick(e.target.checked)} />
            <Tick on={done} />
          </span>
          <span className="item-text">{item.text}</span>
        </label>
        <span
          className="handle"
          aria-hidden="true"
          onPointerDown={(e) => {
            e.preventDefault()
            controls.start(e)
          }}
        >
          <svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor">
            {[5, 10, 15].map((y) => (
              <rect key={y} x="3" y={y - 1} width="14" height="2" rx="1" />
            ))}
          </svg>
        </span>
        <button className="more" aria-expanded={open} aria-label={`More for ${item.text}`} onClick={props.onToggleOpen}>
          <svg aria-hidden="true" width="20" height="20" viewBox="0 0 20 20" fill="currentColor">
            {[4, 10, 16].map((x) => (
              <circle key={x} cx={x} cy="10" r="1.8" />
            ))}
          </svg>
        </button>
      </div>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div className="item-actions" {...expand}>
            {editing ? (
              <form
                className="inline-form item-actions-inner"
                onSubmit={(e) => {
                  e.preventDefault()
                  const value = draft.trim()
                  if (value) void save(list.rename(item.id, value))
                  setEditing(false)
                }}
              >
                <label className="field">
                  <span className="field-label">New name for {item.text}</span>
                  <input className="input" autoFocus value={draft} onChange={(e) => setDraft(e.target.value)} />
                </label>
                <button type="submit" className="outline-button">
                  Save
                </button>
                <button type="button" className="text-button" onClick={() => setEditing(false)}>
                  Cancel
                </button>
              </form>
            ) : (
              <div className="item-actions-inner">
                <button
                  className="outline-button"
                  aria-label={`Rename ${item.text}`}
                  onClick={() => {
                    setDraft(item.text)
                    setEditing(true)
                  }}
                >
                  Rename
                </button>
                <button
                  className="outline-button"
                  aria-label={`Move ${item.text} up`}
                  disabled={index === 0}
                  onClick={() => void save(list.move(item.id, index - 1))}
                >
                  Up
                </button>
                <button
                  className="outline-button"
                  aria-label={`Move ${item.text} down`}
                  disabled={index === count - 1}
                  onClick={() => void save(list.move(item.id, index + 1))}
                >
                  Down
                </button>
                <button className="outline-button" aria-label={`Archive ${item.text}`} onClick={() => (props.onToggleOpen(), void save(list.archive(item.id)))}>
                  Archive
                </button>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </Reorder.Item>
  )
}

/** The checkbox from the packing design: slate fill and a tick that draws in. */
export function Tick({ on }: { on: boolean }) {
  const c = usePalette()
  return (
    <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24">
      <motion.rect
        x="2"
        y="2"
        width="20"
        height="20"
        rx="3"
        stroke={c.action}
        strokeWidth="2"
        initial={false}
        animate={{ fill: on ? c.action : c.card }}
        transition={quick}
      />
      <motion.path
        d="M7 12.5L10.5 16L17 8.5"
        fill="none"
        stroke={c.onAction}
        strokeWidth="2.6"
        initial={false}
        animate={{ pathLength: on ? 1 : 0, opacity: on ? 1 : 0 }}
        transition={quick}
      />
    </svg>
  )
}
