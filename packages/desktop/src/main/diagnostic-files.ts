import { lstatSync, readdirSync } from "node:fs"
import { isAbsolute, join } from "node:path"
import { isExportableDiagnosticName } from "./log-redaction"

const EXPORT_WINDOW = 24 * 60 * 60 * 1000
const MAX_EXPORT_FILE_SIZE = 50 * 1024 * 1024
const MAX_EXPORT_DEPTH = 8

export type DiagnosticEntry = { name: string; path: string }

export function collectDiagnosticEntries(dir: string, prefix: string, now = Date.now()): DiagnosticEntry[] {
  try {
    const root = lstatSync(dir)
    if (root.isSymbolicLink() || !root.isDirectory()) return []
  } catch {
    return []
  }
  const cutoff = now - EXPORT_WINDOW
  const result: DiagnosticEntry[] = []

  const walk = (current: string, depth: number) => {
    if (depth > MAX_EXPORT_DEPTH) return
    let entries: string[]
    try {
      entries = readdirSync(current)
    } catch {
      return
    }

    for (const entry of entries) {
      const file = join(current, entry)
      try {
        const info = lstatSync(file)
        if (info.isSymbolicLink()) continue
        if (info.isDirectory()) {
          walk(file, depth + 1)
          continue
        }
        if (!info.isFile() || info.mtimeMs < cutoff || info.size > MAX_EXPORT_FILE_SIZE) continue
        const relative = file.slice(dir.length + 1)
        if (!relative || isAbsolute(relative)) continue
        const name = join(prefix, relative).replace(/\\/g, "/")
        if (!isExportableDiagnosticName(name)) continue
        result.push({ name, path: file })
      } catch {
        continue
      }
    }
  }

  walk(dir, 0)
  return result
}
