import { MainLogger } from "electron-log"
import log from "electron-log/main.js"
import { app, crashReporter, shell } from "electron"
import { mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs"
import { ZipWriter, BlobWriter, BlobReader } from "@zip.js/zip.js"
import { dirname, join } from "node:path"
import { collectDiagnosticEntries, type DiagnosticEntry } from "./diagnostic-files"
import { sanitizeDiagnosticText, sanitizeLogValue } from "./log-redaction"

const MAX_LOG_AGE_DAYS = 7
const TAIL_LINES = 1000

let root = ""
let run = ""

let logger: MainLogger
export const getLogger = () => logger

const redactLogMessage: (typeof log.hooks)[number] = (message) => ({
  ...message,
  data: message.data.map((value) => sanitizeLogValue(value)),
})

export function initLogging() {
  initRunDirectory()
  log.transports.file.maxSize = 5 * 1024 * 1024
  log.transports.file.resolvePathFn = (_vars, message) =>
    join(
      run,
      `${safeLogName(message?.scope ?? (message?.variables?.processType === "renderer" ? "renderer" : "main"))}.log`,
    )
  if (!log.hooks.includes(redactLogMessage)) log.hooks.push(redactLogMessage)
  log.initialize({ preload: false, spyRendererConsole: true })
  initConsoleTransport()
  cleanup()
  return (logger = log)
}

export function initCrashReporter() {
  const dir = join(app.getPath("userData"), "Crashpad")
  mkdirSync(dir, { recursive: true })
  app.setPath("crashDumps", dir)
  crashReporter.start({ uploadToServer: false, compress: true })
  write("crash", "crash reporter started", { path: dir })
}

export async function exportDebugLogs() {
  const output = join(app.getPath("downloads"), `unassigned-code-debug-${stamp()}.zip`)
  write("main", "exporting debug logs", { output })
  await writeZip(output, [
    { name: "manifest.json", data: Buffer.from(JSON.stringify(manifest(), null, 2)) },
    ...collectDiagnosticEntries(root, "desktop"),
    ...serverLogRoots().flatMap((dir, i) => collectDiagnosticEntries(dir, `server-${i + 1}`)),
  ])
  shell.showItemInFolder(output)
  return output
}

export function write(
  name: string,
  message: string,
  extra?: Record<string, unknown>,
  level: "info" | "warn" | "error" = "info",
) {
  if (!run) return
  const scoped = log.scope(safeLogName(name))
  if (extra !== undefined) {
    scoped[level](message, extra)
    return
  }
  scoped[level](message)
}

export function tail(): string {
  try {
    const path = log.transports.file.getFile().path
    const contents = readFileSync(path, "utf8")
    const lines = contents.split("\n")
    return lines.slice(Math.max(0, lines.length - TAIL_LINES)).join("\n")
  } catch {
    return ""
  }
}

function initRunDirectory() {
  root = join(app.getPath("userData"), "logs")
  run = join(root, stamp())
  mkdirSync(run, { recursive: true })
}

function stamp() {
  return new Date()
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d+Z$/, "")
}

function safeLogName(name: string) {
  return name.replace(/[^a-z0-9_.-]/gi, "_") || "main"
}

function cleanup() {
  const dir = root || dirname(log.transports.file.getFile().path)
  const cutoff = Date.now() - MAX_LOG_AGE_DAYS * 24 * 60 * 60 * 1000

  for (const entry of readdirSync(dir)) {
    const file = join(dir, entry)
    try {
      const info = statSync(file)
      if (info.mtimeMs < cutoff) rmSync(file, { recursive: true, force: true })
    } catch {
      continue
    }
  }
}

function manifest() {
  return {
    generated: new Date().toISOString(),
    version: app.getVersion(),
    name: app.getName(),
    packaged: app.isPackaged,
    platform: process.platform,
    arch: process.arch,
    versions: process.versions,
    uptime: process.uptime(),
    userData: app.getPath("userData"),
    logs: root,
    currentRun: run,
    crashDumps: app.getPath("crashDumps"),
    serverLogs: serverLogRoots(),
  }
}

function serverLogRoots() {
  const userData = app.getPath("userData")
  return [join(userData, "data", "opencode", "log"), join(userData, "opencode", "log")]
}

type Entry = DiagnosticEntry | { name: string; data: Buffer }

async function writeZip(output: string, entries: Entry[]) {
  const writer = new ZipWriter(new BlobWriter("application/zip"))
  for (const entry of entries) {
    const raw = "data" in entry ? entry.data : readFileSync(entry.path)
    const data = Buffer.from(sanitizeDiagnosticText(entry.name, raw.toString("utf8")))
    await writer.add(entry.name, new BlobReader(new Blob([new Uint8Array(data)])))
  }
  const zip = await writer.close()
  writeFileSync(output, Buffer.from(await zip.arrayBuffer()))
}

function initConsoleTransport() {
  const write = log.transports.console.writeFn.bind(log.transports.console)
  log.transports.console.writeFn = (options) => {
    try {
      write(options)
    } catch (err) {
      if (!isBrokenPipe(err)) throw err
      log.transports.console.level = false
    }
  }
}

function isBrokenPipe(err: unknown) {
  return typeof err === "object" && err !== null && "code" in err && err.code === "EPIPE"
}
