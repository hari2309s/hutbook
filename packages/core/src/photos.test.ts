import { describe, expect, it } from "vitest"
import { addPlanItem, newPlan, type PlanDoc } from "./plan.js"
import { checkPlanShape } from "./planShape.js"
import {
  addPhoto,
  archivedPhotos,
  coverPhoto,
  dayForPhoto,
  emptyPhotoBook,
  fromTrip,
  photoLimit,
  photoRoom,
  photosOn,
  setCoverPhoto,
  setPhotoArchived,
  setPhotoCaption,
  setPhotoDay,
  storyPhotos,
  type NewPhoto,
} from "./photos.js"

// Photos in a trip's story (D51, D52): each phone's own book, kept on that
// phone beside the pictures, never in the trip.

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
    const b = emptyPhotoBook()
    addPhoto(photo("b", "2027-04-14T14:12"))(b)
    addPhoto(photo("a", "2027-04-14T09:30"))(b)
    addPhoto(photo("c", "2027-04-13T20:41"))(b)
    expect(storyPhotos(b).map((x) => x.id)).toEqual(["c", "a", "b"])
    expect(photosOn(p, b, "2027-04-14").map((x) => x.id)).toEqual(["a", "b"])
  })

  it("keep a photo whose day left the trip as waiting for a day", () => {
    const p = plan()
    const b = emptyPhotoBook()
    addPhoto(photo("a", "2027-04-16T10:00"))(b)
    p.dates = { start: "2027-04-12", end: "2027-04-15" }
    expect(photosOn(p, b, null).map((x) => x.id)).toEqual(["a"])
  })

  it("are taken out and put back, never removed, and a photo taken out stops being the cover", () => {
    const b = emptyPhotoBook()
    addPhoto(photo("a", "2027-04-14T10:00"))(b)
    setCoverPhoto("a")(b)
    expect(coverPhoto(b)?.id).toBe("a")
    setPhotoArchived("a", true)(b)
    expect(storyPhotos(b)).toEqual([])
    expect(archivedPhotos(b).map((x) => x.id)).toEqual(["a"])
    expect(coverPhoto(b)).toBeUndefined()
    setPhotoArchived("a", false)(b)
    expect(storyPhotos(b).map((x) => x.id)).toEqual(["a"])
    expect(b.photos.a).toBeDefined()
  })

  it("can't make a photo that's taken out, or isn't there, the cover", () => {
    const b = emptyPhotoBook()
    addPhoto(photo("a", "2027-04-14T10:00"))(b)
    setPhotoArchived("a", true)(b)
    setCoverPhoto("a")(b)
    setCoverPhoto("nope")(b)
    expect(b.cover).toBeUndefined()
  })

  it("change caption and day, and ignore a photo that isn't there", () => {
    const b = emptyPhotoBook()
    addPhoto(photo("a", "2027-05-05T10:00"))(b)
    setPhotoDay("a", "2027-04-15")(b)
    setPhotoCaption("a", "The first field past Lisse")(b)
    expect(b.photos.a).toMatchObject({ day: "2027-04-15", caption: "The first field past Lisse" })
    setPhotoCaption("a", "")(b)
    expect(b.photos.a?.caption).toBeUndefined()
    expect(() => setPhotoDay("nope", "2027-04-15")(b)).not.toThrow()
  })

  it("have room for 4 a day, 4 more on a hike or celebration day, and at least 12, in each phone's book", () => {
    const p = plan()
    expect(photoLimit(p)).toBe(20)
    // A hike and a celebration on the same day still give 4 more, not 8.
    addPlanItem({ id: "w", kind: "place", text: "Ceremony", day: "2027-04-14", by: "me", at: AT })(p)
    p.items.w!.forGuests = true
    expect(photoLimit(p, new Set(["2027-04-13", "2027-04-14"]))).toBe(28)
    const short: PlanDoc = { ...plan(), dates: { start: "2027-04-12", end: "2027-04-12" } }
    expect(photoLimit(short)).toBe(12)
    // 20, and 4 more for the celebration on the 14th: 24 in all.
    const b = emptyPhotoBook()
    for (let n = 0; n < 15; n++) addPhoto(photo(`p${n}`, "2027-04-13T10:00"))(b)
    expect(photoRoom(p, b)).toBe(9)
    setPhotoArchived("p0", true)(b)
    expect(photoRoom(p, b)).toBe(10)
    // Another phone's book doesn't take this one's room.
    expect(photoRoom(p, emptyPhotoBook())).toBe(24)
    for (let n = 15; n < 40; n++) addPhoto(photo(`p${n}`, "2027-04-13T10:00"))(b)
    expect(photoRoom(p, b)).toBe(0)
  })

  it("copy across from the trip only the photos this phone has, and the cover if it's one of them", () => {
    const p: PlanDoc = { ...plan(), photos: { a: { ...photo("a", "2027-04-14T10:00") }, b: { ...photo("b", "2027-04-14T11:00") } }, coverPhoto: "b" }
    const mine = fromTrip(p, (id) => id === "a")
    expect(Object.keys(mine.photos)).toEqual(["a"])
    expect(mine.cover).toBeUndefined()
    const both = fromTrip(p, () => true)
    expect(both.cover).toBe("b")
    // A copy: changing the phone's book leaves the trip as it was.
    setPhotoCaption("a", "Mine")(both)
    expect(p.photos?.a?.caption).toBeUndefined()
  })

  it("leave older trips with photos noted in them readable", () => {
    expect(checkPlanShape({ ...plan(), photos: { a: photo("a", "2027-04-14T10:00") }, coverPhoto: "a" })).toBe(true)
    expect(checkPlanShape({ ...plan(), photos: { a: { day: 5, width: 1, height: 1, by: "me", addedAt: AT } } })).toBe(false)
  })
})
