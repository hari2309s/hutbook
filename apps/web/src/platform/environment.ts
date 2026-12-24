// Facts about this browser for the test page. Nothing here leaves the phone
// unless the person copies the report.

export function isInstalled(): boolean {
  const iosStandalone = (navigator as Navigator & { standalone?: boolean }).standalone === true
  return iosStandalone || matchMedia("(display-mode: standalone)").matches
}

export function worksOffline(): boolean {
  return !!navigator.serviceWorker?.controller
}

/**
 * Bytes this app has stored, and may store, as the browser reports them.
 * Undefined if the browser can't say. Browsers round these, so they are rough.
 */
export async function storageEstimate(): Promise<{ usage?: number; quota?: number } | undefined> {
  try {
    return await navigator.storage?.estimate?.()
  } catch {
    return undefined
  }
}

export async function storageUsedMb(): Promise<number | undefined> {
  const estimate = await storageEstimate()
  return estimate?.usage !== undefined ? estimate.usage / (1024 * 1024) : undefined
}
