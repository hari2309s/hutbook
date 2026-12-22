// Camera access, behind one small module. Scanning needs it, and granting it
// may make browsers reveal real local addresses instead of hidden `.local`
// names, which matters on a hotspot. The test page measures both ways.

export class CameraError extends Error {
  override name = "CameraError"
}

export async function openCamera(): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new CameraError("This browser can't use the camera here. Paste the code instead.")
  }
  try {
    return await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: "environment" } },
      audio: false,
    })
  } catch (e) {
    const name = e instanceof DOMException ? e.name : ""
    if (name === "NotAllowedError") throw new CameraError("Camera access was refused. Paste the code instead.")
    if (name === "NotFoundError") throw new CameraError("No camera found. Paste the code instead.")
    throw new CameraError("The camera didn't start. Paste the code instead.")
  }
}

export function closeCamera(stream: MediaStream | undefined) {
  for (const track of stream?.getTracks() ?? []) track.stop()
}

/** Runs `task` with the camera switched on, then switches it off again. */
export async function withCameraOn<T>(task: () => Promise<T>): Promise<T> {
  const stream = await openCamera()
  try {
    return await task()
  } finally {
    closeCamera(stream)
  }
}
