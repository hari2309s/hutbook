import * as A from "@automerge/automerge"
import { describe, expect, it } from "vitest"
import { addPlanItem, newPlan, type PlanDoc } from "./plan.js"
import { checkPlanShape } from "./planShape.js"
import { addPhoto, archivedPhotos, dayForPhoto, photoLimit, photoRoom, photosOn, setCoverPhoto, setPhotoArchived, setPhotoCaption, setPhotoDay, storyPhotos, type NewPhoto } from "./photos.js"

// Photos in a trip's story (D51): what they are and where they go, in the
// plan; the pictures stay in phone storage.

const AT = "2027-04-20T10:00:00.000Z"
const plan = () => newPlan({ name: "Amsterdam, tulips and windmills", dates: { start: "2027-04-12", end: "2027-04-16" }, kinds: [], by: "me", byName: "John" })
const photo = (id: string, takenAt?: string, day: string | null = takenAt?.slice(0, 10) ?? null): NewPhoto => ({ id, day, width: 1600, height: 1200, bytes: 300_000, by: "me", addedAt: AT, ...(takenAt ? { takenAt } : {}) })

describe("story photos", () => {
  it("go on the day they were taken, or wait for one when it's outside the trip", () => {
    const p = plan()
    expect(dayForPhoto(p, "2027-04-14T14:12")).toBe("2027-04-14")
    expect(dayForPhoto(p, "2027-05-05T09:00")).toBeNull()
    expect(dayForPhoto(p, undefined)).toBeNull()
  })

  it("stay in the order they were taken, whatever order they were added in", () => {
    const p = plan()
    addPhoto(photo("b", "2027-04-14T14:12"))(p)
    addPhoto(photo("a", "2027-04-14T09:30"))(p)
    addPhoto(photo("c", "2027-04-13T20:41"))(p)
    expect(storyPhotos(p).map((x) => x.id)).toEqual(["c", "a", "b"])
    expect(photosOn(p, "2027-04-14").map((x) => x.id)).toEqual(["a", "b"])
  })

  it("keep a photo whose day left the trip as waiting for a day", () => {
    const p = plan()
    addPhoto(photo("a", "2027-04-16T10:00"))(p)
    p.dates = { start: "2027-04-12", end: "2027-04-15" }
    expect(photosOn(p, null).map((x) => x.id)).toEqual(["a"])
  })

  it("are taken out and put back, never removed, and a photo taken out stops being the cover", () => {
    const p = plan()
    addPhoto(photo("a", "2027-04-14T10:00"))(p)
    setCoverPhoto("a")(p)
    expect(p.coverPhoto).toBe("a")
    setPhotoArchived("a", true)(p)
    expect(storyPhotos(p)).toEqual([])
    expect(archivedPhotos(p).map((x) => x.id)).toEqual(["a"])
    expect(p.coverPhoto).toBeUndefined()
    setPhotoArchived("a", false)(p)
    expect(storyPhotos(p).map((x) => x.id)).toEqual(["a"])
    expect(p.photos?.a).toBeDefined()
  })

  it("can't make a photo that's taken out, or isn't there, the cover", () => {
    const p = plan()
    addPhoto(photo("a", "2027-04-14T10:00"))(p)
    setPhotoArchived("a", true)(p)
    setCoverPhoto("a")(p)
    setCoverPhoto("nope")(p)
    expect(p.coverPhoto).toBeUndefined()
  })

  it("change caption and day, and ignore a photo that isn't there", () => {
    const p = plan()
    addPhoto(photo("a", "2027-05-05T10:00"))(p)
    setPhotoDay("a", "2027-04-15")(p)
    setPhotoCaption("a", "The first field past Lisse")(p)
    expect(p.photos?.a).toMatchObject({ day: "2027-04-15", caption: "The first field past Lisse" })
    setPhotoCaption("a", "")(p)
    expect(p.photos?.a?.caption).toBeUndefined()
    expect(() => setPhotoDay("nope", "2027-04-15")(p)).not.toThrow()
  })

  it("have room for 4 a day, 4 more on a hike or celebration day, and at least 12", () => {
    const p = plan()
    expect(photoLimit(p)).toBe(20)
    // A hike and a celebration on the same day still give 4 more, not 8.
    addPlanItem({ id: "w", kind: "place", text: "Ceremony", day: "2027-04-14", by: "me", at: AT })(p)
    p.items.w!.forGuests = true
    expect(photoLimit(p, new Set(["2027-04-13", "2027-04-14"]))).toBe(28)
    const short: PlanDoc = { ...plan(), dates: { start: "2027-04-12", end: "2027-04-12" } }
    expect(photoLimit(short)).toBe(12)
    // 20, and 4 more for the celebration on the 14th: 24 in all.
    for (let n = 0; n < 15; n++) addPhoto(photo(`p${n}`, "2027-04-13T10:00"))(p)
    expect(photoRoom(p)).toBe(9)
    setPhotoArchived("p0", true)(p)
    expect(photoRoom(p)).toBe(10)
    for (let n = 15; n < 40; n++) addPhoto(photo(`p${n}`, "2027-04-13T10:00"))(p)
    expect(photoRoom(p)).toBe(0)
  })

  it("keep a trip with photos readable, and refuse photos of the wrong shape", () => {
    const doc = A.change(A.from(plan() as unknown as Record<string, unknown>), (d) => addPhoto(photo("a", "2027-04-14T10:00"))(d as unknown as PlanDoc))
    expect(checkPlanShape(A.toJS(doc))).toBe(true)
    expect(checkPlanShape({ ...plan(), photos: { a: { day: 5, width: 1, height: 1, by: "me", addedAt: AT } } })).toBe(false)
    expect(checkPlanShape({ ...plan(), photos: { a: { ...photo("a"), width: -1 } } })).toBe(false)
  })
})
