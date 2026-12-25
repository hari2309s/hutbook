import { describe, expect, it } from "vitest"

// The first script draws the frame at once, before Automerge's WASM has
// compiled (loading.ts). One value import from Automerge, from core's main
// entry (which brings Automerge), or from the maps code pulls all of that
// into it, and a cold start shows a blank page again: a regression once
// came from a single import in screenFocus.ts. This walks every module the
// first script loads, following static imports only, and fails on any such
// import. Type imports are fine: they are gone after compiling.
//
// The built file is checked too, by size and contents, in
// e2e/firstScript.spec.ts.

/** Every source file's text, keyed "./path/file.ts". */
const SOURCES = import.meta.glob(["./**/*.ts", "./**/*.tsx", "!./**/*.test.ts", "!./**/*.test.tsx"], { query: "?raw", import: "default", eager: true }) as Record<string, string>

/** Packages the first script must never load. Subpaths such as `@hutbook/core/brand` are fine. */
const FORBIDDEN = [/^@hutbook\/core$/, /^@automerge\//, /^pmtiles$/, /^maplibre-gl$/, /^@mapbox\/vector-tile$/, /^pbf$/]

const STATEMENT = /\b(import|export)\s+(type\s+)?([\w*{}\s,$]*?)\s*from\s*["']([^"']+)["']|\bimport\s*["']([^"']+)["']/g

type Found = { from: string; spec: string; typeOnly: boolean }

function importsOf(file: string): Found[] {
  const code = (SOURCES[file] ?? "")
    // Comments may mention imports in words.
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:"'`])\/\/.*$/gm, "$1")
  const out: Found[] = []
  for (const m of code.matchAll(STATEMENT)) {
    const spec = m[4] ?? m[5]!
    const clause = (m[3] ?? "").trim()
    const braces = /^\{([^}]*)\}$/.exec(clause)
    const typeOnly = !!m[2] || (!!braces && braces[1]!.split(",").every((s) => !s.trim() || s.trim().startsWith("type ")))
    out.push({ from: file, spec, typeOnly })
  }
  return out
}

/** "./maps/jobs/state.ts" importing "../areas.js" gives "./maps/areas.ts". */
function resolveLocal(from: string, spec: string): string | undefined {
  const parts = from.split("/").slice(0, -1)
  for (const p of spec.split("/")) {
    if (p === "..") parts.pop()
    else if (p !== ".") parts.push(p)
  }
  const bare = parts.join("/").replace(/\.(js|jsx|ts|tsx)$/, "")
  return [`${bare}.ts`, `${bare}.tsx`, `${bare}/index.ts`, `${bare}/index.tsx`].find((f) => f in SOURCES)
}

/** Every module the first script loads, and every value import of a package from them. */
function walk(entry: string): { modules: Set<string>; packages: Found[] } {
  const modules = new Set<string>()
  const packages: Found[] = []
  const queue = [entry]
  while (queue.length > 0) {
    const file = queue.pop()!
    if (modules.has(file)) continue
    modules.add(file)
    for (const found of importsOf(file)) {
      if (found.typeOnly) continue
      if (found.spec.startsWith(".")) {
        const next = resolveLocal(file, found.spec)
        if (next) queue.push(next)
      } else packages.push(found)
    }
  }
  return { modules, packages }
}

describe("the first script", () => {
  const { modules, packages } = walk("./main.tsx")

  it("loads nothing from Automerge, core's main entry, or the maps code", () => {
    const bad = packages.filter((p) => FORBIDDEN.some((f) => f.test(p.spec))).map((p) => `${p.from} imports ${p.spec}`)
    expect(bad).toEqual([])
  })

  it("is walked for real: the frame and the download notices are in it, the screens are not", () => {
    expect(modules).toContain("./App.tsx")
    expect(modules).toContain("./DownloadNotice.tsx")
    expect(modules).toContain("./maps/jobs/state.ts")
    expect(modules).not.toContain("./Screens.tsx")
    expect(modules).not.toContain("./maps/jobs/runner.ts")
    expect(modules).not.toContain("./maps/areas.ts")
    expect(modules).not.toContain("./places/mapSearch.ts")
  })

  it("tells value imports from type imports", () => {
    expect(importsOf("./maps/areas.ts").some((f) => f.spec === "pmtiles" && !f.typeOnly)).toBe(true)
    expect(importsOf("./maps/jobs/machine.ts").every((f) => f.typeOnly)).toBe(true)
  })
})
