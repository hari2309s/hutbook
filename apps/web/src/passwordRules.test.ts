import { describe, expect, it } from "vitest"
import { newPasswordProblem, passwordStrength } from "./passwordRules.js"

// New account passwords (D48): easy-to-guess ones are refused, the rest are
// allowed with a word on how strong they are.

const level = (p: string, email?: string) => passwordStrength(p, email).level

describe("new account passwords", () => {
  it("refuses short ones, and says how many more characters", () => {
    expect(level("")).toBe("empty")
    expect(passwordStrength("abc1!").words).toBe("Too short: 3 more characters at least.")
    expect(level("Tr4il!x")).toBe("weak")
  })

  it("refuses the most used passwords, numbers and symbols round them too", () => {
    for (const p of ["password", "Password123!", "qwerty2024", "!!iloveyou!!", "hutbook99", "Passw0rd"]) expect(level(p), p).toBe("weak")
  })

  it("refuses runs of keys, letters or numbers, one character again and again, and short numbers", () => {
    for (const p of ["12345678", "87654321", "qwertyui", "asdfghjk", "abcdefgh", "abcd1234", "aaaaaaaaaa", "83920174"]) expect(level(p), p).toBe("weak")
  })

  it("refuses a password that is mostly the email's name", () => {
    expect(level("johnsmith1", "john.smith@example.com")).toBe("weak")
    expect(level("johnsmith-carries-a-lantern", "john.smith@example.com")).toBe("strong")
  })

  it("allows the rest, and calls long or varied ones strong", () => {
    expect(level("Hutten-7x")).toBe("fair")
    expect(level("lanternbridge")).toBe("fair")
    expect(level("Lantern-Bridge7")).toBe("strong")
    expect(level("four quiet words here")).toBe("strong")
  })

  it("asks for the same password twice", () => {
    expect(newPasswordProblem("", "")).toBe("Choose a password of at least 8 characters.")
    expect(newPasswordProblem("password1", "password1")).toMatch(/^Too easy to guess/)
    expect(newPasswordProblem("Lantern-Bridge7", "Lantern-Bridge")).toBe("The two passwords aren’t the same. Type it again.")
    expect(newPasswordProblem("Lantern-Bridge7", "Lantern-Bridge7")).toBeUndefined()
  })
})
