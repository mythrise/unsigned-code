import { describe, expect, test } from "bun:test"
import { join } from "node:path"
import { clearSidecarSecrets, restoreUserXdg, sidecarXdgEnv } from "./sidecar-xdg"

describe("desktop sidecar XDG isolation", () => {
  test("isolates OpenCode paths while preserving the user's shell environment for child commands", () => {
    const env = sidecarXdgEnv(join("/", "desktop"), {
      XDG_CONFIG_HOME: "/user/config",
      XDG_DATA_HOME: "/user/data",
      XDG_STATE_HOME: "/user/state",
    })

    expect(env).toMatchObject({
      XDG_CONFIG_HOME: join("/", "desktop", "config"),
      XDG_DATA_HOME: join("/", "desktop", "data"),
      XDG_CACHE_HOME: join("/", "desktop", "cache"),
      XDG_STATE_HOME: join("/", "desktop", "state"),
    })

    expect(restoreUserXdg(env)).toBe(true)
    expect(env).toEqual({
      XDG_CONFIG_HOME: "/user/config",
      XDG_DATA_HOME: "/user/data",
      XDG_STATE_HOME: "/user/state",
    })
  })

  test("restores unset XDG variables to their platform defaults and consumes invalid handoff data", () => {
    const env = sidecarXdgEnv(join("/", "desktop"), {})
    expect(restoreUserXdg(env)).toBe(true)
    expect(env).toEqual({})

    const invalid: NodeJS.ProcessEnv = {
      UNSIGNED_DESKTOP_USER_XDG: "not-json",
      XDG_CONFIG_HOME: join("/", "desktop", "config"),
    }
    expect(restoreUserXdg(invalid)).toBe(false)
    expect(invalid).toEqual({ XDG_CONFIG_HOME: join("/", "desktop", "config") })
  })

  test("removes desktop-only credentials before terminal and Agent child processes start", () => {
    const env: NodeJS.ProcessEnv = {
      HOME: "/user",
      OPENCODE_CONFIG_CONTENT: '{"provider":{}}',
      OPENCODE_DISABLE_SHARE: "1",
      OPENCODE_PURE: "1",
      OPENCODE_SERVER_PASSWORD: "local-secret",
      OPENCODE_SERVER_USERNAME: "opencode",
      OPENCODE_UNSIGNED_ONLY: "1",
    }

    clearSidecarSecrets(env)
    expect(env).toEqual({
      HOME: "/user",
      OPENCODE_DISABLE_SHARE: "1",
      OPENCODE_PURE: "1",
      OPENCODE_UNSIGNED_ONLY: "1",
    })
  })

  test("keeps Windows user-data paths as filesystem paths", () => {
    const env = sidecarXdgEnv("C:\\Users\\测试 User\\AppData\\Roaming\\io.unsigned.desktop", {})
    expect(env.XDG_CONFIG_HOME).toBe("C:\\Users\\测试 User\\AppData\\Roaming\\io.unsigned.desktop\\config")
    expect(env.XDG_DATA_HOME).toBe("C:\\Users\\测试 User\\AppData\\Roaming\\io.unsigned.desktop\\data")
  })
})
