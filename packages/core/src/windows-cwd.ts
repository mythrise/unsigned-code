import { mkdtempSync, rmSync, symlinkSync } from "node:fs"
import os from "node:os"
import path from "node:path"

export const MAX_WINDOWS_CWD_LENGTH = 258

export type WindowsCwdAlias = {
  readonly cwd: string
  readonly aliased: boolean
  readonly dispose: () => void
}

function removeAliasRoot(root: string) {
  try {
    rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 })
  } catch {
    // Cleanup must never take down the sidecar. A stale temp junction is safer
    // than turning a terminal close or failed child process into an app crash.
  }
}

export function needsWindowsCwdAlias(cwd: string, platform: NodeJS.Platform = process.platform) {
  return platform === "win32" && path.win32.resolve(cwd).length > MAX_WINDOWS_CWD_LENGTH
}

export function createWindowsCwdAlias(cwd: string, platform: NodeJS.Platform = process.platform): WindowsCwdAlias {
  if (!needsWindowsCwdAlias(cwd, platform)) return { cwd, aliased: false, dispose: () => {} }

  const target = path.win32.resolve(cwd)
  const root = mkdtempSync(path.join(os.tmpdir(), "opencode-cwd-"))
  const alias = path.join(root, "cwd")
  if (alias.length > MAX_WINDOWS_CWD_LENGTH) {
    removeAliasRoot(root)
    throw new Error(`Temporary Windows cwd alias exceeds ${MAX_WINDOWS_CWD_LENGTH} characters`)
  }

  try {
    symlinkSync(target, alias, "junction")
  } catch (error) {
    removeAliasRoot(root)
    throw error
  }

  let disposed = false
  return {
    cwd: alias,
    aliased: true,
    dispose: () => {
      if (disposed) return
      disposed = true
      removeAliasRoot(root)
    },
  }
}
