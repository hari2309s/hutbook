// How strong a new account password is (D48), with no imports and no list
// from the internet: worked out on the phone as it's typed. Passwords that
// are easy to guess are refused; the rest are allowed, with a word on how
// strong they are. The server also asks for at least 8 characters.

export const PASSWORD_MIN = 8

/** Words that are among the most guessed passwords, with any numbers or symbols round them taken off first. */
const COMMON = new Set([
  "password", "passwort", "passw0rd", "qwerty", "qwertz", "azerty", "iloveyou", "welcome", "letmein", "monkey", "dragon", "sunshine",
  "princess", "football", "baseball", "soccer", "superman", "batman", "starwars", "master", "shadow", "admin", "administrator", "login",
  "trustno", "whatever", "freedom", "hello", "secret", "changeme", "default", "abc", "abcd", "abcdef", "test", "guest", "user",
  "computer", "internet", "michael", "jennifer", "jordan", "charlie", "liverpool", "arsenal", "chelsea", "summer", "winter",
  "flower", "cookie", "chocolate", "pokemon", "minecraft", "hutbook", "berlin", "hallo", "schatz",
])

/** Rows of keys and runs of numbers or letters that are guessed first. */
const RUNS = ["0123456789", "9876543210", "abcdefghijklmnopqrstuvwxyz", "qwertyuiop", "asdfghjkl", "zxcvbnm", "qwertzuiop", "yxcvbnm", "azertyuiop", "1q2w3e4r5t6y"]

export type PasswordStrength = {
  /** "weak" is refused; "fair" and "strong" are allowed. */
  level: "empty" | "weak" | "fair" | "strong"
  /** What to show under the box, in plain words. */
  words: string
}

/** How strong `password` is for an account with `email`, in words. */
export function passwordStrength(password: string, email = ""): PasswordStrength {
  if (password.length === 0) return { level: "empty", words: `At least ${PASSWORD_MIN} characters. Three or four words you’ll remember work well.` }
  if (password.length < PASSWORD_MIN) return { level: "weak", words: `Too short: ${PASSWORD_MIN - password.length} more ${PASSWORD_MIN - password.length === 1 ? "character" : "characters"} at least.` }
  const lower = password.toLowerCase()
  const core = lower.replace(/^[\d\W_]+|[\d\W_]+$/g, "")
  if (COMMON.has(core) || COMMON.has(lower)) return { level: "weak", words: "Too easy to guess: it’s one of the most used passwords." }
  if (/^(.)\1+$/.test(password)) return { level: "weak", words: "Too easy to guess: it’s one character, again and again." }
  if (/^\d+$/.test(password) && password.length < 12) return { level: "weak", words: "Too easy to guess: numbers alone are tried quickly. Add letters, or make it longer." }
  if (RUNS.some((run) => run.includes(lower) || run.includes(core.length >= 4 ? core : "\u0000"))) return { level: "weak", words: "Too easy to guess: it’s a row of keys or a run of letters or numbers." }
  const name = email.split("@")[0]?.toLowerCase().replace(/[^a-z0-9]/g, "") ?? ""
  if (name.length >= 3 && lower.replace(/[^a-z0-9]/g, "").includes(name) && password.length - name.length < 6) return { level: "weak", words: "Too easy to guess: it’s mostly your email’s name." }
  const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z\d]/].filter((k) => k.test(password)).length
  if (password.length >= 14 || (password.length >= 12 && kinds >= 3)) return { level: "strong", words: "Strong." }
  return { level: "fair", words: "Good enough, and could be stronger: a longer one is harder to guess." }
}

/** What stops this new password, with its repeat, from being used, or undefined if nothing does. */
export function newPasswordProblem(password: string, again: string, email = ""): string | undefined {
  const s = passwordStrength(password, email)
  if (s.level === "empty") return `Choose a password of at least ${PASSWORD_MIN} characters.`
  if (s.level === "weak") return s.words
  if (password !== again) return "The two passwords aren’t the same. Type it again."
  return undefined
}
