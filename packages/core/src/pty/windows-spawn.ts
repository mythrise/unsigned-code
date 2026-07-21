import path from "node:path"
import { MAX_WINDOWS_CWD_LENGTH } from "../windows-cwd"

const WINDOWS_SAFE_CWD = 200

export type WindowsPtyLaunch = {
  command: string
  args: string[]
  cwd: string
  startupInput?: string
}

export class UnsupportedWindowsPtyCwdError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "UnsupportedWindowsPtyCwdError"
  }
}

function shellName(command: string) {
  return path.win32.parse(command.replaceAll("/", "\\")).name.toLowerCase()
}

function powershellLiteral(value: string) {
  return `'${value.replaceAll("'", "''")}'`
}

function shellLiteral(value: string) {
  return `'${value.replaceAll("'", `'\\''`)}'`
}

function windowsAppsPowerShell(command: string) {
  return shellName(command) === "pwsh" && command.replaceAll("/", "\\").toLowerCase().includes("\\windowsapps\\")
}

function powershellParent() {
  return path.win32.join(
    process.env.SystemRoot || "C:\\Windows",
    "System32",
    "WindowsPowerShell",
    "v1.0",
    "powershell.exe",
  )
}

function safeWindowsCwd(value: string) {
  let current = value
  while (current.length > WINDOWS_SAFE_CWD) {
    const parent = path.win32.dirname(current)
    if (parent === current) return path.win32.parse(value).root
    current = parent
  }
  return current
}

/**
 * Node 24 / ConPTY cannot start a process with a cwd longer than 258
 * characters. Worse, the current node-pty worker emits an unhandled ENOTCONN
 * when that happens and terminates the whole sidecar. Start supported
 * interactive shells from a shorter ancestor as a final fallback.
 */
export function prepareWindowsPtyLaunch(
  input: WindowsPtyLaunch,
  platform: NodeJS.Platform = process.platform,
): WindowsPtyLaunch {
  if (platform !== "win32") return input

  const cwd = path.win32.resolve(input.cwd)
  const safeCwd = safeWindowsCwd(cwd)
  const name = shellName(input.command)

  // WindowsApps/MSIX PowerShell cannot be the first ConPTY process on this
  // node-pty build. Windows PowerShell can launch it reliably, including when
  // the requested cwd exceeds the Node 24 boundary.
  if (windowsAppsPowerShell(input.command)) {
    if (input.args.some((arg) => /^(?:-|\/)(?:c|command|f|file)$/i.test(arg))) {
      throw new UnsupportedWindowsPtyCwdError("Cannot combine a WindowsApps PowerShell PTY with command arguments")
    }
    const forwarded = [...input.args]
    if (cwd.length > MAX_WINDOWS_CWD_LENGTH) {
      forwarded.push("-NoExit", "-Command", `Set-Location -LiteralPath ${powershellLiteral(cwd)}`)
    }
    const script = `& ${powershellLiteral(input.command)}${
      forwarded.length ? ` ${forwarded.map(powershellLiteral).join(" ")}` : ""
    }`
    return {
      command: powershellParent(),
      args: ["-NoLogo", "-NoProfile", "-Command", script],
      cwd: cwd.length > MAX_WINDOWS_CWD_LENGTH ? safeCwd : cwd,
    }
  }

  if (cwd.length <= MAX_WINDOWS_CWD_LENGTH) return input

  if (name === "pwsh" || name === "powershell") {
    if (input.args.some((arg) => /^(?:-|\/)(?:c|command|f|file)$/i.test(arg))) {
      throw new UnsupportedWindowsPtyCwdError(
        `Cannot combine a long Windows PTY cwd with an existing ${name} command or file argument`,
      )
    }
    return {
      ...input,
      cwd: safeCwd,
      startupInput: `Set-Location -LiteralPath ${powershellLiteral(cwd)}\r`,
    }
  }

  if (name === "cmd") {
    if (input.args.length > 0) {
      throw new UnsupportedWindowsPtyCwdError("Cannot combine a long Windows PTY cwd with existing cmd arguments")
    }
    return {
      ...input,
      cwd: safeCwd,
      startupInput: `cd /d "${cwd.replaceAll('"', '""')}"\r`,
    }
  }

  if (name === "bash") {
    if (input.args.some((arg) => arg !== "-l")) {
      throw new UnsupportedWindowsPtyCwdError("Cannot combine a long Windows PTY cwd with existing bash arguments")
    }
    return {
      ...input,
      cwd: safeCwd,
      startupInput: `cd -- "$(cygpath -u ${shellLiteral(cwd)})"\r`,
    }
  }

  throw new UnsupportedWindowsPtyCwdError(`Shell ${name || input.command} cannot safely open a long Windows PTY cwd`)
}
