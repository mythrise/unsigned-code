export const UNSIGNED_ORIGIN = "https://newapi.54-249-214-114.sslip.io"
const unsignedHost = new URL(UNSIGNED_ORIGIN).hostname

export const UNSIGNED_PAGES = {
  console: { path: "/dashboard", title: "unansigned 控制台" },
  models: { path: "/pricing", title: "unansigned 模型广场" },
  docs: { path: "/docs", title: "unansigned 文档" },
  keys: { path: "/dashboard/token", title: "unansigned API Key 管理" },
} as const

export type UnsignedPage = keyof typeof UNSIGNED_PAGES
export type UnsignedNavigation =
  | { kind: "internal"; url: string }
  | { kind: "external"; url: string }
  | { kind: "blocked" }

export function isUnsignedPage(value: unknown): value is UnsignedPage {
  return typeof value === "string" && Object.hasOwn(UNSIGNED_PAGES, value)
}

export function classifyUnsignedNavigation(value: string): UnsignedNavigation {
  try {
    const url = new URL(value)
    if (url.username || url.password) return { kind: "blocked" }
    if (url.origin === UNSIGNED_ORIGIN) return { kind: "internal", url: url.href }
    if (
      url.hostname === unsignedHost ||
      url.hostname.startsWith(`${unsignedHost}.`) ||
      url.hostname.endsWith(`.${unsignedHost}`)
    )
      return { kind: "blocked" }
    if (url.protocol === "https:" || url.protocol === "http:") return { kind: "external", url: url.href }
    return { kind: "blocked" }
  } catch {
    return { kind: "blocked" }
  }
}
