import { join, win32 } from "node:path"

const USER_XDG_ENV = "UNSIGNED_DESKTOP_USER_XDG"
const XDG_KEYS = ["XDG_CONFIG_HOME", "XDG_DATA_HOME", "XDG_CACHE_HOME", "XDG_STATE_HOME"] as const
const SIDECAR_SECRET_KEYS = ["OPENCODE_CONFIG_CONTENT", "OPENCODE_SERVER_PASSWORD", "OPENCODE_SERVER_USERNAME"] as const

export function sidecarXdgEnv(userDataPath: string, source: Record<string, string | undefined>) {
  const user = Object.fromEntries(XDG_KEYS.map((key) => [key, source[key] ?? null]))
  const append = /^[A-Za-z]:[\\/]/.test(userDataPath) || userDataPath.startsWith("\\\\") ? win32.join : join
  return {
    [USER_XDG_ENV]: JSON.stringify(user),
    XDG_CONFIG_HOME: append(userDataPath, "config"),
    XDG_DATA_HOME: append(userDataPath, "data"),
    XDG_CACHE_HOME: append(userDataPath, "cache"),
    XDG_STATE_HOME: append(userDataPath, "state"),
  }
}

export function restoreUserXdg(env: NodeJS.ProcessEnv) {
  const raw = env[USER_XDG_ENV]
  delete env[USER_XDG_ENV]
  if (!raw) return false

  try {
    const values: unknown = JSON.parse(raw)
    if (!values || typeof values !== "object" || Array.isArray(values)) return false
    for (const key of XDG_KEYS) {
      const value = Reflect.get(values, key)
      if (typeof value === "string") env[key] = value
      else delete env[key]
    }
    return true
  } catch {
    return false
  }
}

export function clearSidecarSecrets(env: NodeJS.ProcessEnv) {
  for (const key of SIDECAR_SECRET_KEYS) delete env[key]
}
