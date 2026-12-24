import { deviceWord } from "./deviceWord.js"

// Errors from the browser and from libraries say things like
// "QuotaExceededError" or "Failed to fetch". The screen gets plain words
// instead. Messages the app writes itself are already plain, and pass
// through as they are.

const STORAGE = new Set(["InvalidStateError", "UnknownError", "DataError", "ConstraintError", "NotReadableError", "TransactionInactiveError", "VersionError", "DataCloneError", "ReadOnlyError"])
// Error types the browser or a library raise on their own. Their messages are for programmers.
const BUILT_IN = new Set(["TypeError", "SyntaxError", "ReferenceError", "EvalError", "URIError", "InternalError", "AggregateError"])
// Words that give away a message meant for programmers.
const TECHNICAL = /[{}<>_=#$\\[\]`|]|\b(undefined|null|NaN|is not a function|cannot read|failed to execute|unexpected token|stack|wasm|panicked|object)\b/i

/** Plain words for what went wrong, as a full sentence. */
export function words(e: unknown): string {
  const name = e instanceof Error || e instanceof DOMException ? e.name : ""
  const message = e instanceof Error || e instanceof DOMException ? e.message : typeof e === "string" ? e : ""
  const device = deviceWord()

  if (name === "QuotaExceededError" || /quota|no space|disk is full|storage is full/i.test(message)) return `This ${device} is out of space. Free some up and try again.`
  if (name === "NetworkError" || /failed to fetch|load failed|networkerror|network request failed|err_internet|offline/i.test(message)) return "No connection. Try again when you have internet."
  if (name === "AbortError") return "It stopped before it finished. Try again."
  if (name === "TimeoutError" || /timed? ?out/i.test(message)) return "It took too long. Try again."
  if (name === "NotAllowedError" || name === "SecurityError" || /permission|not allowed|denied/i.test(message)) return `That wasn’t allowed. Check this ${device}’s settings for the app, then try again.`
  if (name === "NotFoundError") return "That couldn’t be found."
  if (STORAGE.has(name) || /indexeddb|idb|transaction/i.test(message)) return `This ${device} couldn’t store or read that. Try again.`

  // The app's own messages are already plain words.
  if (message && !(e instanceof DOMException) && !BUILT_IN.has(name) && !TECHNICAL.test(message) && message.length <= 200) {
    const m = message.trim()
    return /[.!?]$/.test(m) ? m : `${m}.`
  }
  return `Something went wrong on this ${device}. Try again.`
}
