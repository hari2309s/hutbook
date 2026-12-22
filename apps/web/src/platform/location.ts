import type { Location, Position } from "@hutbook/core"

// GPS only when tapped (rule 6). One reading, never a watch.

export class LocationError extends Error {
  constructor(
    readonly reason: "denied" | "unavailable" | "timeout" | "unsupported",
    message: string,
  ) {
    super(message)
  }
}

export const phoneLocation: Location = {
  current(): Promise<Position> {
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) return reject(new LocationError("unsupported", "This phone can’t share its position with the app."))
      navigator.geolocation.getCurrentPosition(
        (p) =>
          resolve({
            lat: p.coords.latitude,
            lon: p.coords.longitude,
            accuracy: p.coords.accuracy,
            at: new Date(p.timestamp).toISOString(),
            source: "this phone’s GPS",
          }),
        (e) =>
          reject(
            e.code === e.PERMISSION_DENIED
              ? new LocationError("denied", "Location is turned off for this app. Turn it on in the phone’s settings.")
              : e.code === e.TIMEOUT
                ? new LocationError("timeout", "No position yet. Stand in the open and try again.")
                : new LocationError("unavailable", "The phone couldn’t find its position."),
          ),
        // A fresh reading, never an old one passed off as new.
        { enableHighAccuracy: true, maximumAge: 0, timeout: 3 * 60_000 },
      )
    })
  },
}
