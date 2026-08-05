import { UNSIGNED_ORIGIN } from "./unsigned-window-policy"

export const UNSIGNED_LOGIN_PATH = "/sign-in"
export const UNSIGNED_LOGIN_URL = new URL(UNSIGNED_LOGIN_PATH, UNSIGNED_ORIGIN).href

const unsignedLoginRemoteBrand = "unsigned 中转站"
export const UNSIGNED_LOGIN_DISPLAY_BRAND = "unassigned 中转站"

export function unsignedLoginBrandScript() {
  return `(${installUnsignedLoginBrand.toString()})(${JSON.stringify(UNSIGNED_ORIGIN)},${JSON.stringify(unsignedLoginRemoteBrand)},${JSON.stringify(UNSIGNED_LOGIN_DISPLAY_BRAND)})`
}

function installUnsignedLoginBrand(expectedOrigin: string, remoteBrand: string, displayBrand: string) {
  if (location.origin !== expectedOrigin) return false

  const state = globalThis as typeof globalThis & { __unassignedLoginBrandObserver?: MutationObserver }
  const blocked = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE", "TEXTAREA", "OPTION"])
  const replace = (value: string) => value.split(remoteBrand).join(displayBrand)
  const replaceText = (root: Node) => {
    if (root.nodeType === Node.TEXT_NODE) {
      if (!root.parentElement || blocked.has(root.parentElement.tagName)) return
      const value = root.nodeValue ?? ""
      const next = replace(value)
      if (next !== value) root.nodeValue = next
      return
    }
    if (root.nodeType === Node.ELEMENT_NODE && blocked.has((root as Element).tagName)) return
    if (
      root.nodeType !== Node.ELEMENT_NODE &&
      root.nodeType !== Node.DOCUMENT_NODE &&
      root.nodeType !== Node.DOCUMENT_FRAGMENT_NODE
    )
      return

    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
    for (let node = walker.nextNode(); node; node = walker.nextNode()) replaceText(node)
  }
  const apply = (root: Node) => {
    const title = document.title
    const next = replace(title)
    if (next !== title) document.title = next
    replaceText(root)
  }

  const root = document.documentElement
  if (!root) return false
  apply(root)
  if (state.__unassignedLoginBrandObserver) return true

  state.__unassignedLoginBrandObserver = new MutationObserver((records) => {
    records.forEach((record) => {
      if (record.type === "characterData") replaceText(record.target)
      record.addedNodes.forEach(replaceText)
    })
    const title = document.title
    const next = replace(title)
    if (next !== title) document.title = next
  })
  state.__unassignedLoginBrandObserver.observe(root, { childList: true, subtree: true, characterData: true })
  return true
}

export type UnsignedLoginAction = { type: "retry" } | { type: "save-proxy"; port: number } | { type: "clear-proxy" }

export function isAbortedNavigationError(error: unknown) {
  if (typeof error !== "object" || error === null) return false
  const value = error as { code?: unknown; errno?: unknown; message?: unknown }
  if (value.code === "ERR_ABORTED" || value.errno === -3) return true
  return typeof value.message === "string" && /ERR_ABORTED|\(-3\) loading/.test(value.message)
}

export function parseUnsignedLoginAction(value: string): UnsignedLoginAction | undefined {
  try {
    const url = new URL(value)
    if (
      url.protocol !== "unsigned-login:" ||
      url.username ||
      url.password ||
      (url.pathname !== "" && url.pathname !== "/") ||
      url.hash
    )
      return
    if (url.hostname === "retry" && !url.search) return { type: "retry" }
    if (url.hostname === "clear-proxy" && !url.search) return { type: "clear-proxy" }
    if (url.hostname !== "save-proxy" || [...url.searchParams.keys()].some((key) => key !== "port")) return
    const raw = url.searchParams.get("port")
    if (!raw || !/^\d+$/.test(raw)) return
    const port = Number(raw)
    if (!Number.isInteger(port) || port < 1 || port > 65_535) return
    return { type: "save-proxy", port }
  } catch {
    return
  }
}

export function unsignedLoginFallbackHTML(input: { message: string; proxyPort: number | null }) {
  const message = escapeHTML(input.message)
  const proxyPort = input.proxyPort === null ? "" : String(input.proxyPort)
  return `<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; form-action unsigned-login:" />
    <title>unassigned code · 连接中转站</title>
    <style>
      :root { color-scheme: dark; font-family: Inter, ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
      * { box-sizing: border-box; }
      body { margin: 0; min-height: 100vh; display: grid; place-items: center; color: #f4f4f5; background: radial-gradient(circle at 50% 18%, #242428 0, #0b0b0d 38%, #060607 72%); }
      main { width: min(520px, calc(100vw - 40px)); padding: 38px; border: 1px solid rgba(255,255,255,.12); border-radius: 22px; background: rgba(13,13,15,.86); box-shadow: 0 30px 90px rgba(0,0,0,.55); backdrop-filter: blur(24px); }
      .eyebrow { color: #a1a1aa; font-size: 12px; letter-spacing: .16em; text-transform: uppercase; }
      h1 { margin: 10px 0 12px; font-size: 28px; font-weight: 560; letter-spacing: -.035em; }
      p { margin: 0; color: #b8b8c0; font-size: 14px; line-height: 1.7; }
      .error { margin-top: 18px; padding: 12px 14px; border: 1px solid rgba(248,113,113,.24); border-radius: 12px; color: #fecaca; background: rgba(127,29,29,.16); overflow-wrap: anywhere; }
      label { display: block; margin: 24px 0 8px; color: #e4e4e7; font-size: 13px; }
      .row { display: flex; gap: 10px; }
      input { min-width: 0; flex: 1; height: 42px; padding: 0 13px; border: 1px solid rgba(255,255,255,.15); border-radius: 10px; color: #fafafa; background: #09090b; outline: none; }
      input:focus { border-color: rgba(255,255,255,.42); box-shadow: 0 0 0 3px rgba(255,255,255,.06); }
      button, .button { height: 42px; display: inline-flex; align-items: center; justify-content: center; padding: 0 16px; border: 1px solid rgba(255,255,255,.16); border-radius: 10px; color: #f4f4f5; background: #242428; font: inherit; text-decoration: none; cursor: pointer; }
      button:hover, .button:hover { background: #303036; }
      .primary { color: #09090b; background: #f4f4f5; border-color: #f4f4f5; }
      .primary:hover { background: #d4d4d8; }
      .actions { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 16px; }
      .hint { margin-top: 10px; color: #71717a; font-size: 12px; }
    </style>
  </head>
  <body>
    <main>
      <div class="eyebrow">unassigned code</div>
      <h1>暂时无法打开登录页面</h1>
      <p>请检查网络连接。如果当前网络无法直连中转站，可填写本机梯子的 HTTP/HTTPS 转发端口。保存后应用会自动重启，并将该端口用于登录和模型请求。</p>
      <div class="error">${message}</div>
      <form action="unsigned-login://save-proxy" method="get">
        <label for="port">本机梯子转发端口</label>
        <div class="row">
          <input id="port" name="port" value="${proxyPort}" inputmode="numeric" pattern="[0-9]{1,5}" min="1" max="65535" placeholder="例如 7897" required />
          <button class="primary" type="submit">保存并重启</button>
        </div>
      </form>
      <div class="actions">
        <a class="button" href="unsigned-login://retry">重试连接</a>
        <a class="button" href="unsigned-login://clear-proxy">清除代理并重启</a>
      </div>
      <div class="hint">仅支持 127.0.0.1 上的 HTTP 代理端口，范围 1–65535。</div>
    </main>
  </body>
</html>`
}

function escapeHTML(value: string) {
  return value.replace(/[&<>"']/g, (char) => {
    if (char === "&") return "&amp;"
    if (char === "<") return "&lt;"
    if (char === ">") return "&gt;"
    if (char === '"') return "&quot;"
    return "&#39;"
  })
}
