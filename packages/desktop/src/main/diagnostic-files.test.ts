import { afterEach, describe, expect, test } from "bun:test"
import { mkdtempSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { collectDiagnosticEntries } from "./diagnostic-files"

const roots: string[] = []

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

describe("desktop diagnostic file collection", () => {
  test("collects only recent regular text files", () => {
    const root = mkdtempSync(join(tmpdir(), "unsigned-diagnostics-"))
    roots.push(root)
    mkdirSync(join(root, "nested"))
    writeFileSync(join(root, "main.log"), "ready")
    writeFileSync(join(root, "nested", "events.jsonl"), '{"ok":true}\n')
    writeFileSync(join(root, "crash.dmp"), "binary")

    expect(
      collectDiagnosticEntries(root, "desktop")
        .map((entry) => entry.name)
        .sort(),
    ).toEqual(["desktop/main.log", "desktop/nested/events.jsonl"])
  })

  test.skipIf(process.platform === "win32")("skips file and directory symlinks", () => {
    const root = mkdtempSync(join(tmpdir(), "unsigned-diagnostics-"))
    const outside = mkdtempSync(join(tmpdir(), "unsigned-secret-"))
    roots.push(root, outside)
    writeFileSync(join(outside, "credentials.log"), "token=secret")
    symlinkSync(join(outside, "credentials.log"), join(root, "leak.log"))
    symlinkSync(outside, join(root, "leak-directory"))

    expect(collectDiagnosticEntries(root, "desktop")).toEqual([])
  })

  test.skipIf(process.platform === "win32")("rejects a symlink used as the collection root", () => {
    const parent = mkdtempSync(join(tmpdir(), "unsigned-diagnostics-"))
    const outside = mkdtempSync(join(tmpdir(), "unsigned-secret-"))
    const linkedRoot = join(parent, "logs")
    roots.push(parent, outside)
    writeFileSync(join(outside, "credentials.log"), "token=secret")
    symlinkSync(outside, linkedRoot)

    expect(collectDiagnosticEntries(linkedRoot, "desktop")).toEqual([])
  })
})
