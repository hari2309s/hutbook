import { addProtocol } from "maplibre-gl"
import { Protocol } from "pmtiles"

// One reader for every pmtiles:// map: areas saved on this phone, added by
// key, and the online build read straight from our own address.
let protocol: Protocol | undefined
export function pmtilesProtocol(): Protocol {
  if (!protocol) {
    protocol = new Protocol()
    // pmtiles 4.5 types lag MapLibre 6 slightly; the runtime contract is the same.
    addProtocol("pmtiles", protocol.tilev4 as unknown as Parameters<typeof addProtocol>[1])
  }
  return protocol
}
