import type { SupabaseClient } from "@supabase/supabase-js"
import { useSyncExternalStore } from "react"
import { deviceSlot, isDemo, slotName } from "./slot.js"
import { localStore, sessionStore } from "./local.js"

// An optional account, only to keep a copy of your trips online (D21). The
// app never needs it: no account, no signal, everything still works.
//
// Sign-in is Supabase Auth (Google, or email and password), reached through
// our own address (/sb, rule 5). Its code loads only when someone signs in
// or already has. The session is not refreshed on a timer (rule 6): it is
// checked when the account is used.

const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

/**
 * False until the server is set up (docs/SUPABASE.md); the account parts stay
 * hidden. Always false in the demo (D46): signing in there would back up
 * John's made-up trips as the visitor's own.
 */
export const accountsOn = Boolean(KEY) && !isDemo()

// Kept per device slot, as the lock and the key are: a test slot never
// starts out signed in to the real device's account.
const STORAGE_KEY = slotName("hutbook-account", deviceSlot())
const BACKUP_FILE = "hutbook.backup"
const AFTER_SIGN_IN = "hutbook-after-sign-in"

export type AccountUser = { id: string; email?: string; via: "google" | "email" }
export type AccountState =
  | { state: "off" }
  | { state: "signed-out" }
  | { state: "opening" }
  /** `recovering`: signed in by a link to set a new password, which isn't set yet. */
  | { state: "signed-in"; user: AccountUser; recovering?: boolean }

let current: AccountState = !accountsOn ? { state: "off" } : hasStoredSession() || cameBackFromSignIn() ? { state: "opening" } : { state: "signed-out" }

/** Signed in by a password reset link, until the new password is saved (D48). */
let recovering = false

/**
 * What went wrong with a link from one of our emails, in plain words: read
 * as the app opens, before anything tidies the address. Supabase sends an
 * expired or used link back with `error_code` in the address (D48).
 */
let linkProblem: string | undefined = accountsOn ? readLinkError() : undefined

function readLinkError(): string | undefined {
  try {
    const query = new URLSearchParams(location.search)
    const hash = new URLSearchParams(location.hash.slice(1))
    const code = query.get("error_code") ?? hash.get("error_code")
    if (!code && !query.has("error") && !hash.has("error") && !query.has("error_description") && !hash.has("error_description")) return undefined
    return code === "otp_expired" ? "That link has expired, or it was used already. Ask for a new one below." : "That link didn’t work. Ask for a new one below."
  } catch {
    return undefined
  }
}

/** A link opened in another browser: the sign-in was started in the first one, and only it can finish. */
const OTHER_BROWSER = "That link needs the browser where you signed up or asked for it. If you were signing up, try logging in here. For a new password, ask for a new link here."

/** What went wrong with the email link this visit came from, if anything. */
export function emailLinkProblem(): string | undefined {
  return linkProblem
}

/** Once it has been shown. */
export function clearEmailLinkProblem() {
  linkProblem = undefined
}
const listeners = new Set<() => void>()
function set(next: AccountState) {
  current = next
  for (const l of listeners) l()
}

export function useAccount(): AccountState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => current,
  )
}

function hasStoredSession(): boolean {
  try {
    return localStore.get(STORAGE_KEY) !== null
  } catch {
    return false
  }
}

function cameBackFromSignIn(): boolean {
  return new URLSearchParams(location.search).has("code")
}

let client: Promise<SupabaseClient> | undefined
function sb(): Promise<SupabaseClient> {
  if (!accountsOn) return Promise.reject(new Error("Accounts aren’t set up."))
  client ??= import("@supabase/supabase-js").then(({ createClient }) => {
    const c = createClient(`${location.origin}/sb`, KEY!, {
      auth: { flowType: "pkce", autoRefreshToken: false, persistSession: true, detectSessionInUrl: true, storageKey: STORAGE_KEY },
    })
    c.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY") recovering = true
      if (event === "SIGNED_OUT") recovering = false
      const u = session?.user
      set(
        u
          ? { state: "signed-in", user: { id: u.id, email: u.email, via: u.app_metadata?.provider === "google" ? "google" : "email" }, ...(recovering ? { recovering: true } : {}) }
          : { state: "signed-out" },
      )
    })
    return c
  })
  return client
}

/** The address without what a sign-in link added to it: its code, its flow, or its error. */
function tidyAddress() {
  const url = new URL(location.href)
  for (const k of ["code", "sb_flow_id", "error", "error_code", "error_description"]) url.searchParams.delete(k)
  const hash = new URLSearchParams(url.hash.slice(1))
  if (hash.has("error") || hash.has("error_code") || hash.has("error_description")) url.hash = ""
  history.replaceState(null, "", url.pathname + url.search + url.hash)
}

/**
 * On open: only if someone is signed in, has just come back from signing
 * in, or came from an email link that didn't work. Returns where to go
 * next, if anywhere: the account screen after a link from an email.
 */
export async function openAccount(): Promise<string | undefined> {
  if (linkProblem !== undefined) {
    tidyAddress()
    if (current.state !== "opening") return "/account"
  }
  if (current.state !== "opening") return undefined
  // Noted first: supabase-js takes the code out of the address once it has used it.
  const backWithCode = cameBackFromSignIn()
  let session = false
  try {
    const c = await sb()
    const { data } = await c.auth.getSession()
    session = !!data.session
    if (!session) set({ state: "signed-out" })
    // supabase-js says a link was a password reset on its next turn: wait
    // that one turn, once, so the screen can ask for the new password.
    if (session && backWithCode) await new Promise((next) => setTimeout(next))
  } catch {
    // Couldn't check (offline with an expired session, say). Show signed
    // out rather than claim a sign-in we can't confirm (rule 2).
    if (current.state === "opening") set({ state: "signed-out" })
  }
  if (backWithCode) {
    // Back with a code but no session: the link was opened in another browser.
    if (!session && linkProblem === undefined) linkProblem = OTHER_BROWSER
    tidyAddress()
  }
  const after = sessionStore.get(AFTER_SIGN_IN) ?? undefined
  sessionStore.remove(AFTER_SIGN_IN)
  if (recovering || linkProblem !== undefined) return "/account"
  return after
}

/** Leaves the app for Google's sign-in page, then comes back to `returnTo`. */
export async function signInWithGoogle(returnTo: string): Promise<void> {
  const c = await sb()
  sessionStore.set(AFTER_SIGN_IN, returnTo)
  const { error } = await c.auth.signInWithOAuth({ provider: "google", options: { redirectTo: `${location.origin}/` } })
  if (error) throw new Error(words(error.message))
}

/** Returns "confirm" when the address must be confirmed from the email first. */
export async function signUpWithEmail(email: string, password: string, returnTo: string): Promise<"signed-in" | "confirm"> {
  const c = await sb()
  sessionStore.set(AFTER_SIGN_IN, returnTo)
  const { data, error } = await c.auth.signUp({ email, password, options: { emailRedirectTo: `${location.origin}/` } })
  if (error) throw new Error(words(error.message))
  return data.session ? "signed-in" : "confirm"
}

export async function signInWithEmail(email: string, password: string): Promise<void> {
  const c = await sb()
  const { error } = await c.auth.signInWithPassword({ email, password })
  if (error) throw new Error(words(error.message))
}

export async function sendPasswordReset(email: string): Promise<void> {
  const c = await sb()
  const { error } = await c.auth.resetPasswordForEmail(email, { redirectTo: `${location.origin}/` })
  if (error) throw new Error(words(error.message))
}

/** Saves a new password, after a reset link. Resolves only once the server has it (rule 2). */
export async function setNewPassword(password: string): Promise<void> {
  const c = await sb()
  const { error } = await c.auth.updateUser({ password })
  if (error) throw new Error(words(error.message))
}

/** After the new password is saved and said so: the account screen goes back to normal. */
export function endRecovery() {
  recovering = false
  if (current.state === "signed-in") set({ state: "signed-in", user: current.user })
}

/** Signs out on this phone only. The online copy stays. */
export async function signOut(): Promise<void> {
  const c = await sb()
  await c.auth.signOut({ scope: "local" })
  set({ state: "signed-out" })
}

// ---------------------------------------------------------------- the online copy

export type BackupInfo = { savedAt: string; size: number } | null

async function signedIn(): Promise<{ c: SupabaseClient; id: string }> {
  const c = await sb()
  const { data, error } = await c.auth.getUser()
  if (error || !data.user) throw new Error("You’re signed out. Sign in again to use your online copy.")
  return { c, id: data.user.id }
}

/** What is online now: its time and size, or null if there is no copy. */
export async function backupInfo(): Promise<BackupInfo> {
  const { c, id } = await signedIn()
  const { data, error } = await c.storage.from("backups").list(id, { search: BACKUP_FILE })
  if (error) throw new Error(words(error.message))
  const f = data.find((x) => x.name === BACKUP_FILE)
  if (!f) return null
  return { savedAt: f.updated_at ?? f.created_at ?? "", size: (f.metadata?.size as number | undefined) ?? 0 }
}

/** Replaces the online copy. Resolves only once the server has it (rule 2). */
export async function uploadBackup(file: Blob): Promise<void> {
  const { c, id } = await signedIn()
  const { error } = await c.storage.from("backups").upload(`${id}/${BACKUP_FILE}`, file, { upsert: true, contentType: "application/octet-stream" })
  if (error) throw new Error(words(error.message))
}

export async function downloadBackup(): Promise<Blob> {
  const { c, id } = await signedIn()
  const { data, error } = await c.storage.from("backups").download(`${id}/${BACKUP_FILE}`)
  if (error || !data) throw new Error(error ? words(error.message) : "No online copy found.")
  return data
}

/** Supabase's messages, in plain words where we know them. */
function words(message: string): string {
  if (/invalid login credentials/i.test(message)) return "That email and password don’t match."
  if (/already registered/i.test(message)) return "There’s already an account with this email. Log in instead."
  if (/password should be at least/i.test(message)) return "The password needs at least 8 characters."
  if (/email not confirmed/i.test(message)) return "Confirm your email first, using the link we sent."
  if (/should be different from the old password/i.test(message)) return "That’s the password you have now. Choose a different one."
  const wait = /only request this after (\d+) seconds/i.exec(message)
  if (wait) return `Wait ${wait[1]} seconds, then ask again.`
  if (/rate limit/i.test(message)) return "Too many emails were asked for. Try again later."
  if (/signups not allowed/i.test(message)) return "Signing up is closed for now."
  if (/failed to fetch|network/i.test(message)) return "No connection to the server. Try again with internet."
  return message
}
