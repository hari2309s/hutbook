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
  | { state: "signed-in"; user: AccountUser }

let current: AccountState = !accountsOn ? { state: "off" } : hasStoredSession() || cameBackFromSignIn() ? { state: "opening" } : { state: "signed-out" }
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
    c.auth.onAuthStateChange((_event, session) => {
      const u = session?.user
      set(u ? { state: "signed-in", user: { id: u.id, email: u.email, via: u.app_metadata?.provider === "google" ? "google" : "email" } } : { state: "signed-out" })
    })
    return c
  })
  return client
}

/**
 * On open: only if someone is signed in, or has just come back from
 * signing in. Returns where to go next after a sign-in, if anywhere.
 */
export async function openAccount(): Promise<string | undefined> {
  if (current.state !== "opening") return undefined
  try {
    const c = await sb()
    const { data } = await c.auth.getSession()
    if (!data.session) set({ state: "signed-out" })
  } catch {
    // Couldn't check (offline with an expired session, say). Show signed
    // out rather than claim a sign-in we can't confirm (rule 2).
    if (current.state === "opening") set({ state: "signed-out" })
  }
  if (cameBackFromSignIn()) history.replaceState(null, "", location.pathname + location.hash)
  const after = sessionStore.get(AFTER_SIGN_IN) ?? undefined
  sessionStore.remove(AFTER_SIGN_IN)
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
  if (/failed to fetch|network/i.test(message)) return "No connection to the server. Try again with internet."
  return message
}
