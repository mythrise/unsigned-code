import { describe, expect, test } from "bun:test"
import { lstatSync } from "fs"
import { mkdtemp, mkdir, rm, writeFile } from "fs/promises"
import os from "os"
import path from "path"
import { Shell } from "@opencode-ai/core/shell"
import { FSUtil } from "@opencode-ai/core/fs-util"
import { which } from "@opencode-ai/core/util/which"

const withShell = async (shell: string | undefined, fn: () => void | Promise<void>) => {
  const prev = process.env.SHELL
  if (shell === undefined) delete process.env.SHELL
  else process.env.SHELL = shell
  Shell.acceptable.reset()
  Shell.preferred.reset()
  try {
    await fn()
  } finally {
    if (prev === undefined) delete process.env.SHELL
    else process.env.SHELL = prev
    Shell.acceptable.reset()
    Shell.preferred.reset()
  }
}

describe("shell", () => {
  test("normalizes shell names", () => {
    expect(Shell.name("/bin/bash")).toBe("bash")
    if (process.platform === "win32") {
      expect(Shell.name("C:/tools/NU.EXE")).toBe("nu")
      expect(Shell.name("C:/tools/PWSH.EXE")).toBe("pwsh")
    }
  })

  test("detects login shells", () => {
    expect(Shell.login("/bin/bash")).toBe(true)
    expect(Shell.login("C:/tools/pwsh.exe")).toBe(false)
  })

  test("detects posix shells", () => {
    expect(Shell.posix("/bin/bash")).toBe(true)
    expect(Shell.posix("/bin/fish")).toBe(false)
    expect(Shell.posix("C:/tools/pwsh.exe")).toBe(false)
  })

  test("falls back when configured shell cannot be resolved", async () => {
    await withShell(undefined, async () => {
      const preferred = Shell.preferred()
      const acceptable = Shell.acceptable()
      expect(Shell.preferred("opencode-missing-shell")).toBe(preferred)
      expect(Shell.acceptable("opencode-missing-shell")).toBe(acceptable)
    })
  })

  test("falls back for terminal-only acceptable shells", () => {
    expect(Shell.name(Shell.acceptable("fish"))).not.toBe("fish")
    expect(Shell.name(Shell.acceptable("nu"))).not.toBe("nu")
  })

  test("builds command args per shell family", () => {
    expect(Shell.args("/bin/sh", "echo hi", "/tmp")).toEqual(["-c", "echo hi"])
    expect(Shell.args("/usr/bin/fish", "echo hi", "/tmp")).toEqual(["-c", "echo hi"])
    const zsh = Shell.args("/bin/zsh", "echo hi", "/tmp")
    expect(zsh[0]).toBe("-l")
    expect(zsh[1]).toBe("-c")
    expect(zsh.at(-1)).toBe("/tmp")
  })

  if (process.platform === "win32") {
    test("rejects blacklisted shells case-insensitively", async () => {
      await withShell("NU.EXE", async () => {
        expect(Shell.name(Shell.acceptable())).not.toBe("nu")
      })
    })

    test("normalizes Git Bash shell paths from env", async () => {
      const bash = Shell.gitbash()
      if (!bash) return
      const match = /^([a-z]):\\(.*)$/i.exec(bash)
      if (!match) return
      const shell = `/cygdrive/${match[1].toLowerCase()}/${match[2].replaceAll("\\", "/")}`
      await withShell(shell, async () => {
        expect(Shell.preferred()).toBe(FSUtil.windowsPath(shell))
      })
    })

    test("resolves /usr/bin/bash from env to Git Bash", async () => {
      const bash = Shell.gitbash()
      if (!bash) return
      await withShell("/usr/bin/bash", async () => {
        expect(Shell.acceptable()).toBe(bash)
        expect(Shell.preferred()).toBe(bash)
      })
    })

    test("resolves bare bash to Git Bash before PATH", async () => {
      const bash = Shell.gitbash()
      if (!bash) return
      expect(Shell.acceptable("bash")).toBe(bash)
      expect(Shell.preferred("bash")).toBe(bash)
      await withShell("bash", async () => {
        expect(Shell.acceptable()).toBe(bash)
        expect(Shell.preferred()).toBe(bash)
      })
    })

    test("resolves bare PowerShell shells", async () => {
      const shell = which("pwsh") || which("powershell")
      if (!shell) return
      await withShell(path.win32.basename(shell), async () => {
        expect(Shell.preferred()).toBe(shell)
      })
    })

    test("rejects a missing WindowsApps PowerShell alias", () => {
      const shell = path.join(os.tmpdir(), `opencode-missing-${crypto.randomUUID()}`, "WindowsApps", "pwsh.exe")
      expect(Shell.preferred(shell)).not.toBe(shell)
    })

    test("accepts an installed WindowsApps PowerShell alias", () => {
      const shell = [
        process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, "Microsoft", "WindowsApps", "pwsh.exe"),
        process.env.USERPROFILE &&
          path.join(process.env.USERPROFILE, "AppData", "Local", "Microsoft", "WindowsApps", "pwsh.exe"),
      ]
        .filter((item): item is string => Boolean(item))
        .find((item) => {
          try {
            return lstatSync(item).isSymbolicLink()
          } catch {
            return false
          }
        })
      if (!shell) return
      expect(Shell.preferred(shell)).toBe(shell)
    })

    test("skips missing PowerShell 7 candidates", async () => {
      const root = await mkdtemp(path.join(os.tmpdir(), "opencode-shell-"))
      const shell = path.join(root, "Microsoft", "WindowsApps", "pwsh.exe")
      const missing = path.join(root, "missing", "WindowsApps", "pwsh.exe")
      const previous = {
        OPENCODE_PWSH_PATH: process.env.OPENCODE_PWSH_PATH,
        LOCALAPPDATA: process.env.LOCALAPPDATA,
        USERPROFILE: process.env.USERPROFILE,
      }
      await mkdir(path.dirname(shell), { recursive: true })
      await writeFile(shell, "")
      process.env.OPENCODE_PWSH_PATH = missing
      process.env.LOCALAPPDATA = root
      delete process.env.USERPROFILE
      try {
        const paths = (await Shell.list()).map((item) => item.path)
        expect(paths).not.toContain(missing)
        expect(paths).toContain(shell)
      } finally {
        for (const [key, value] of Object.entries(previous)) {
          if (value === undefined) delete process.env[key]
          else process.env[key] = value
        }
        await rm(root, { recursive: true, force: true })
      }
    })
  }
})
