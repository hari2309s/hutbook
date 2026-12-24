// The small-values half of the Storage boundary: settings and other short
// strings kept on this phone (theme, lock, battery notes, the emergency
// card...). Larger things live in IndexedDB behind `KeyStore`, `FileStore`,
// the track and map stores, and documents behind `documentStorage`.
//
// It behaves as the browser's own storage does, so callers keep their own
// handling: `get` is null when nothing is kept, and `set` throws when the
// phone refuses (full, or storage blocked). A native shell can supply its
// own. Imports nothing, so the first screen can use it.

export interface LocalStore {
  get(key: string): string | null
  /** Throws if the phone refuses to keep it. */
  set(key: string, value: string): void
  remove(key: string): void
  /** Forgets every value kept here. */
  clear(): void
}

/** Reads the browser storage only when called, as the screens did before. */
function browserStore(area: () => Storage): LocalStore {
  return {
    get: (key) => area().getItem(key),
    set: (key, value) => area().setItem(key, value),
    remove: (key) => area().removeItem(key),
    clear: () => area().clear(),
  }
}

/** Kept until removed. */
export const localStore: LocalStore = browserStore(() => localStorage)

/** Kept until the app's tab or window closes. */
export const sessionStore: LocalStore = browserStore(() => sessionStorage)
