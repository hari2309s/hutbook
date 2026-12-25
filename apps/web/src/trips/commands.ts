// Backslash commands in a day (screen 57). A line that starts with "\" is a
// command if its first word is one; typing more narrows the list. Anything
// else stays exactly as typed, as a plain note.

export type CommandName = "place" | "weather" | "ticket" | "cost"

export const COMMANDS: readonly { name: CommandName; words: string }[] = [
  { name: "place", words: "Look up a place" },
  { name: "weather", words: "Forecast for this day" },
  { name: "ticket", words: "Attach a ticket" },
  { name: "cost", words: "Add what it cost" },
]

export type LineRead =
  | { kind: "plain" }
  /** "\" or "\pl": the commands that start that way, in order. */
  | { kind: "menu"; matches: (typeof COMMANDS)[number][] }
  /** "\xyz": no command starts that way. It stays a plain note. */
  | { kind: "unknown" }
  /** "\place mirama": a whole command, and the words after it. */
  | { kind: "command"; name: CommandName; rest: string }

export function readLine(text: string): LineRead {
  const t = text.replace(/^\s+/, "")
  if (!t.startsWith("\\")) return { kind: "plain" }
  const m = /^\\(\S*)(\s+([\s\S]*))?$/.exec(t)
  const word = (m?.[1] ?? "").toLowerCase()
  const spaced = m?.[2] !== undefined
  const whole = COMMANDS.find((c) => c.name === word)
  if (whole && spaced) return { kind: "command", name: whole.name, rest: (m?.[3] ?? "").trim() }
  if (spaced) return { kind: "unknown" }
  const matches = COMMANDS.filter((c) => c.name.startsWith(word))
  return matches.length > 0 ? { kind: "menu", matches } : { kind: "unknown" }
}
