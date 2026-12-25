// The passphrase rules (D40), with no imports, so screens that load with
// the app can use them without pulling in the sync code.

/** Long enough that guessing it is slow even with the file in hand. */
export const PASSPHRASE_MIN = 10

/** What's wrong with a new passphrase and its repeat, in plain words, or undefined if nothing is. */
export function passphraseProblem(first: string, again: string): string | undefined {
  if (first.length < PASSPHRASE_MIN) return `The passphrase needs at least ${PASSPHRASE_MIN} characters. A few words you’ll remember work well.`
  if (first !== again) return "The two don’t match. Type the passphrase again."
  return undefined
}
