export const RENDERER_PROTOCOL = "oc"
export const RENDERER_HOST = "renderer"

export type RendererNavigation =
  | { kind: "internal"; url: string }
  | { kind: "external"; url: string }
  | { kind: "blocked" }

type OpenLinkRequest = {
  target: unknown
  frameUrl: unknown
  isMainFrame: boolean
  hasRegisteredWindow: boolean
}

function parseUrl(value: unknown) {
  if (typeof value !== "string" || value.length === 0) return
  try {
    return new URL(value)
  } catch {
    return
  }
}

function hasCredentials(url: URL) {
  return Boolean(url.username || url.password)
}

function isHttp(url: URL) {
  return url.protocol === "https:" || url.protocol === "http:"
}

function devOrigin(value: string | null | undefined) {
  const url = parseUrl(value)
  if (!url || hasCredentials(url) || !isHttp(url)) return
  return url.origin
}

export function resolveRendererDevUrl(
  isPackaged: boolean,
  value: string | undefined = process.env.ELECTRON_RENDERER_URL,
) {
  return isPackaged ? null : value || null
}

export function isTrustedRendererUrl(value: unknown, devRendererUrl: string | null | undefined) {
  const url = parseUrl(value)
  if (!url || hasCredentials(url)) return false

  if (devRendererUrl) {
    const origin = devOrigin(devRendererUrl)
    return Boolean(origin && isHttp(url) && url.origin === origin)
  }

  return url.protocol === `${RENDERER_PROTOCOL}:` && url.host === RENDERER_HOST
}

export function isTrustedRendererHtmlUrl(value: unknown, devRendererUrl: string | null | undefined) {
  const url = parseUrl(value)
  return Boolean(url?.pathname.endsWith(".html") && isTrustedRendererUrl(value, devRendererUrl))
}

export function classifyRendererNavigation(
  value: unknown,
  devRendererUrl: string | null | undefined,
): RendererNavigation {
  const url = parseUrl(value)
  if (!url || hasCredentials(url)) return { kind: "blocked" }
  if (isTrustedRendererUrl(url.href, devRendererUrl)) return { kind: "internal", url: url.href }
  if (isHttp(url)) return { kind: "external", url: url.href }
  return { kind: "blocked" }
}

export function authorizeOpenLink(request: OpenLinkRequest, devRendererUrl: string | null | undefined) {
  if (!request.isMainFrame || !request.hasRegisteredWindow) return
  if (!isTrustedRendererUrl(request.frameUrl, devRendererUrl)) return

  const target = classifyRendererNavigation(request.target, devRendererUrl)
  if (target.kind !== "external") return
  return target.url
}
