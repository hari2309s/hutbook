import { describe, expect, it } from "vitest"
import { APP_NAME } from "./index.js"

describe("core", () => {
  it("exposes the display name from one constant", () => {
    expect(APP_NAME).toBe("Hutbook")
  })
})
