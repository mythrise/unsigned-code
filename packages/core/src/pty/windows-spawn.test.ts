import { describe, expect, test } from "bun:test"
import { mkdirSync, mkdtempSync, rmSync } from "node:fs"
import os from "node:os"
import path from "node:path"
import { createWindowsCwdAlias, MAX_WINDOWS_CWD_LENGTH } from "../windows-cwd"
import { prepareWindowsPtyLaunch, UnsupportedWindowsPtyCwdError } from "./windows-spawn"

const longCwd = `C:\\workspace\\${"long-segment\\".repeat(24)}end`

describe("prepareWindowsPtyLaunch", () => {
  test("leaves non-Windows and short Windows launches unchanged", () => {
    const launch = { command: "pwsh", args: [], cwd: "C:\\workspace" }
    expect(prepareWindowsPtyLaunch(launch, "linux")).toBe(launch)
    expect(prepareWindowsPtyLaunch(launch, "win32")).toBe(launch)
  })

  test("uses the measured Node 24 cwd boundary", () => {
    const root = "C:\\"
    const supported = root + "x".repeat(258 - root.length)
    const unsupported = supported + "x"
    expect(prepareWindowsPtyLaunch({ command: "pwsh", args: [], cwd: supported }, "win32").cwd).toBe(supported)
    expect(prepareWindowsPtyLaunch({ command: "pwsh", args: [], cwd: unsupported }, "win32").cwd).not.toBe(unsupported)
  })

  test("enters a long cwd from an interactive PowerShell session", () => {
    const cwd = `${longCwd}'quoted`
    const launch = prepareWindowsPtyLaunch({ command: "C:\\PowerShell\\pwsh.exe", args: [], cwd }, "win32")
    expect(launch).toEqual({
      command: "C:\\PowerShell\\pwsh.exe",
      cwd: expect.any(String),
      args: [],
      startupInput: `Set-Location -LiteralPath '${cwd.replaceAll("'", "''")}'\r`,
    })
    expect(launch.cwd.length).toBeLessThan(260)
    expect(cwd.startsWith(launch.cwd)).toBe(true)
  })

  test("bootstraps WindowsApps PowerShell through Windows PowerShell", () => {
    const command = "C:\\Program Files\\WindowsApps\\Microsoft.PowerShell_7.6.3.0_x64__8wekyb3d8bbwe\\pwsh.exe"
    const launch = prepareWindowsPtyLaunch({ command, args: [], cwd: longCwd }, "win32")
    expect(launch.command).toEndWith("\\System32\\WindowsPowerShell\\v1.0\\powershell.exe")
    expect(launch.cwd.length).toBeLessThan(260)
    expect(longCwd.startsWith(launch.cwd)).toBe(true)
    expect(launch.args.slice(0, 3)).toEqual(["-NoLogo", "-NoProfile", "-Command"])
    expect(launch.args[3]).toContain(`& '${command}'`)
    expect(launch.args[3]).toContain(`'-NoExit' '-Command' 'Set-Location -LiteralPath ''${longCwd}'''`)
    expect(launch.startupInput).toBeUndefined()
  })

  test("boots WindowsApps PowerShell from a junction alias for a real long cwd", () => {
    if (process.platform !== "win32") return

    const root = mkdtempSync(path.join(os.tmpdir(), "opencode-windowsapps-cwd-test-"))
    const target = Array.from({ length: 6 }, (_, index) => `segment-${index}-${"x".repeat(40)}`).reduce(
      (result, segment) => path.join(result, segment),
      root,
    )
    expect(target.length).toBeGreaterThan(MAX_WINDOWS_CWD_LENGTH)
    mkdirSync(target, { recursive: true })

    const alias = createWindowsCwdAlias(target)
    try {
      const command = "C:\\Program Files\\WindowsApps\\Microsoft.PowerShell_7.6.3.0_x64__8wekyb3d8bbwe\\pwsh.exe"
      const launch = prepareWindowsPtyLaunch({ command, args: [], cwd: alias.cwd }, "win32")

      expect(alias.aliased).toBe(true)
      expect(launch.command).toEndWith("\\System32\\WindowsPowerShell\\v1.0\\powershell.exe")
      expect(launch.cwd).toBe(alias.cwd)
      expect(launch.args[3]).toBe(`& '${command}'`)
      expect(launch.startupInput).toBeUndefined()
    } finally {
      alias.dispose()
      rmSync(root, { recursive: true, force: true })
    }
  })

  test("enters a long cwd from cmd and Git Bash", () => {
    expect(prepareWindowsPtyLaunch({ command: "cmd.exe", args: [], cwd: longCwd }, "win32")).toEqual({
      command: "cmd.exe",
      cwd: expect.any(String),
      args: [],
      startupInput: `cd /d "${longCwd}"\r`,
    })

    expect(prepareWindowsPtyLaunch({ command: "D:\\Git\\bin\\bash.exe", args: ["-l"], cwd: longCwd }, "win32")).toEqual(
      {
        command: "D:\\Git\\bin\\bash.exe",
        cwd: expect.any(String),
        args: ["-l"],
        startupInput: expect.stringContaining("cygpath -u"),
      },
    )
  })

  test("rejects long-path launches that cannot be wrapped safely", () => {
    expect(() =>
      prepareWindowsPtyLaunch({ command: "pwsh.exe", args: ["-Command", "echo hi"], cwd: longCwd }, "win32"),
    ).toThrow(UnsupportedWindowsPtyCwdError)
    expect(() => prepareWindowsPtyLaunch({ command: "nu.exe", args: [], cwd: longCwd }, "win32")).toThrow(
      UnsupportedWindowsPtyCwdError,
    )
  })
})
