import { describe, expect, test } from "bun:test"
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync } from "node:fs"
import os from "node:os"
import path from "node:path"
import { createWindowsCwdAlias, MAX_WINDOWS_CWD_LENGTH, needsWindowsCwdAlias } from "./windows-cwd"

describe("Windows cwd alias", () => {
  test("uses the measured Node 24 cwd boundary", () => {
    const root = "C:\\"
    expect(needsWindowsCwdAlias(root + "x".repeat(MAX_WINDOWS_CWD_LENGTH - root.length), "win32")).toBe(false)
    expect(needsWindowsCwdAlias(root + "x".repeat(MAX_WINDOWS_CWD_LENGTH + 1 - root.length), "win32")).toBe(true)
    expect(needsWindowsCwdAlias(root + "x".repeat(300), "linux")).toBe(false)
  })

  test("creates an idempotently disposable junction for a long cwd", () => {
    if (process.platform !== "win32") return

    const root = mkdtempSync(path.join(os.tmpdir(), "opencode-windows-cwd-test-"))
    const target = Array.from({ length: 6 }, (_, index) => `segment-${index}-${"x".repeat(40)}`).reduce(
      (result, segment) => path.join(result, segment),
      root,
    )
    expect(target.length).toBeGreaterThan(MAX_WINDOWS_CWD_LENGTH)
    mkdirSync(target, { recursive: true })

    try {
      const result = createWindowsCwdAlias(target)
      expect(result.aliased).toBe(true)
      expect(result.cwd.length).toBeLessThanOrEqual(MAX_WINDOWS_CWD_LENGTH)
      expect(realpathSync.native(result.cwd)).toBe(realpathSync.native(target))

      result.dispose()
      result.dispose()
      expect(existsSync(result.cwd)).toBe(false)
      expect(existsSync(target)).toBe(true)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})
