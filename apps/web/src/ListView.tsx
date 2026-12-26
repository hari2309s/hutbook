import { words } from "./errorWords.js"
import { ALERT, ARCHIVED, EMPTY, FIELD, FIELD_LABEL, FOOTER_NOTE, INLINE_FORM, INPUT, META, OUTLINE_BUTTON, ROW, ROWS, ROW_NAME, SAVING, SUBTITLE, TEXT_BUTTON, TITLE } from "./ui/classes.js"
import type { ListItem } from "@hutbook/core"
import { AnimatePresence, Reorder, motion, useDragControls } from "motion/react"
import { useEffect, useRef, useState } from "react"
import { appear, expand, settle } from "./motion.js"
import { useSharedList, type Device, type ListState } from "./sync/device.js"
import { useSavesPending } from "./sync/saving.js"
import { Tick } from "./ui/Tick.js"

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
      <h2 className={TITLE}>{list.items.length === 0 ? "Nothing on the list yet" : `${done} of ${list.items.length} ticked`}</h2>
      <p className={SUBTITLE}>Shared list</p>

      <Items list={list} save={save} open={open} setOpen={setOpen} />
      {list.items.length === 0 && <p className={EMPTY}>Add the first thing below. It works without internet.</p>}

      <AddForm onAdd={(text) => save(list.add(text))} />
      <p role="status" aria-label="Save status" className={SAVING}>
        {saving > 0 ? "Saving…" : ""}
      </p>
      <AnimatePresence>
        {error && (
          <motion.p role="alert" className={ALERT} {...appear}>
            {error}
          </motion.p>
        )}
      </AnimatePresence>

      {list.archived.length > 0 && (
        <details className={ARCHIVED}>
          <summary>Archived ({list.archived.length})</summary>
          <ul aria-label="Archived items" className={ROWS}>
            <AnimatePresence initial={false}>
              {list.archived.map((item) => (
                <motion.li key={item.id} className={ROW} {...expand}>
                  <span className={ROW_NAME}>{item.text}</span>
                  <button className={TEXT_BUTTON} onClick={() => void save(list.restore(item.id))} aria-label={`Restore ${item.text}`}>
                    Restore
                  </button>
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>
        </details>
      )}

      <p className={META} aria-label="People on this list">
        On this list: {people || "only you so far"}
      </p>
      <p className={META}>
        List version <code aria-label="List version">{list.version}</code>
      </p>
      <p className={FOOTER_NOTE}>Works offline. Ticks reach the other phone when you next sync.</p>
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
    <Reorder.Group as="ul" axis="y" values={order} onReorder={setOrder} className="mx-0 mt-5 mb-0 list-none p-0" aria-label="Items">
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
      className={`${INLINE_FORM} add-form`}
      onSubmit={(e) => {
        e.preventDefault()
        const value = text.trim()
        if (!value) return
        // Clear at once so the next item can be typed; put it back if the save fails.
        setText("")
        void onAdd(value).then((ok) => ok || setText((current) => current || value))
      }}
    >
      <label className={FIELD}>
        <span className={FIELD_LABEL}>New item</span>
        <input id="new-item" className={INPUT} value={text} onChange={(e) => setText(e.target.value)} enterKeyHint="done" />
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
      className="border-t border-line-soft bg-light"
      initial={{ opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: "auto" }}
      exit={{ opacity: 0, height: 0 }}
      transition={settle}
      style={{ position: "relative" }}
    >
      <div className="grid min-h-[54px] grid-cols-[38px_minmax(0,1fr)_var(--touch)_var(--touch)] items-center">
        <label className="contents cursor-pointer">
          <span className="tick">
            <input type="checkbox" checked={done} onChange={(e) => tick(e.target.checked)} />
            <Tick on={done} />
          </span>
          <span className="px-0 pt-2.5 pb-1.5 text-17 leading-[1.25] font-normal wrap-anywhere">{item.text}</span>
        </label>
        <span
          className="flex size-touch cursor-grab touch-none items-center justify-center text-muted"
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
          <motion.div className="overflow-hidden" {...expand}>
            {editing ? (
              <form
                className={`${INLINE_FORM} flex-wrap pt-0.5 pr-0 pb-3.5 pl-[38px]`}
                onSubmit={(e) => {
                  e.preventDefault()
                  const value = draft.trim()
                  if (value) void save(list.rename(item.id, value))
                  setEditing(false)
                }}
              >
                <label className={FIELD}>
                  <span className={FIELD_LABEL}>New name for {item.text}</span>
                  <input className={INPUT} autoFocus value={draft} onChange={(e) => setDraft(e.target.value)} />
                </label>
                <button type="submit" className={OUTLINE_BUTTON}>
                  Save
                </button>
                <button type="button" className={TEXT_BUTTON} onClick={() => setEditing(false)}>
                  Cancel
                </button>
              </form>
            ) : (
              <div className="flex flex-wrap gap-2 pt-0.5 pr-0 pb-3.5 pl-[38px]">
                <button
                  className={OUTLINE_BUTTON}
                  aria-label={`Rename ${item.text}`}
                  onClick={() => {
                    setDraft(item.text)
                    setEditing(true)
                  }}
                >
                  Rename
                </button>
                <button
                  className={OUTLINE_BUTTON}
                  aria-label={`Move ${item.text} up`}
                  disabled={index === 0}
                  onClick={() => void save(list.move(item.id, index - 1))}
                >
                  Up
                </button>
                <button
                  className={OUTLINE_BUTTON}
                  aria-label={`Move ${item.text} down`}
                  disabled={index === count - 1}
                  onClick={() => void save(list.move(item.id, index + 1))}
                >
                  Down
                </button>
                <button className={OUTLINE_BUTTON} aria-label={`Archive ${item.text}`} onClick={() => (props.onToggleOpen(), void save(list.archive(item.id)))}>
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
