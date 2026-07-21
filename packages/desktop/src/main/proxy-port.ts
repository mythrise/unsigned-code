import { UNSIGNED_PROXY_PORT_KEY } from "./store-keys"
import { getStore } from "./store"

const PROXY_ENV_KEYS = ["HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY", "http_proxy", "https_proxy", "all_proxy"] as const

export function normalizeProxyPort(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null
  const port = typeof value === "number" ? value : Number(value)
  if (!Number.isInteger(port) || port < 1 || port > 65_535) throw new Error("代理端口必须是 1–65535 之间的整数")
  return port
}

export function getProxyPort(): number | null {
  return normalizeProxyPort(getStore().get(UNSIGNED_PROXY_PORT_KEY))
}

export function setProxyPort(value: unknown): number | null {
  const port = normalizeProxyPort(value)
  if (port === null) getStore().delete(UNSIGNED_PROXY_PORT_KEY)
  else getStore().set(UNSIGNED_PROXY_PORT_KEY, port)
  return port
}

export function applyProxyPortToEnv(
  port: number | null,
  env: Record<string, string | undefined> = process.env,
): string | null {
  if (port === null) return null
  const url = `http://127.0.0.1:${port}`
  for (const key of PROXY_ENV_KEYS) env[key] = url
  return url
}
