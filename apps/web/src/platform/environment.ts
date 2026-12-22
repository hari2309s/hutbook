// Facts about this browser for the test page. Nothing here leaves the phone
// unless the person copies the report.

export function isInstalled(): boolean {
  const iosStandalone = (navigator as Navigator & { standalone?: boolean }).standalone === true
  return iosStandalone || matchMedia("(display-mode: standalone)").matches
}

export function worksOffline(): boolean {
  return !!navigator.serviceWorker?.controller
}

export async function storageUsedMb(): Promise<number | undefined> {
  try {
    const estimate = await navigator.storage?.estimate?.()
    return estimate?.usage !== undefined ? estimate.usage / (1024 * 1024) : undefined
  } catch {
    return undefined
  }
}
