import { describe, expect, test } from "bun:test"
import { GlobalWindow } from "happy-dom"
import {
  UNSIGNED_LOGIN_DISPLAY_BRAND,
  UNSIGNED_LOGIN_URL,
  isAbortedNavigationError,
  parseUnsignedLoginAction,
  unsignedLoginBrandScript,
  unsignedLoginFallbackHTML,
} from "./unsigned-login-window-policy"

describe("unsigned login window policy", () => {
  test("uses the deployed relay sign-in route", () => {
    expect(UNSIGNED_LOGIN_URL).toBe("https://newapi.54-249-214-114.sslip.io/sign-in")
  })

  test("treats a superseded Electron navigation as cancellation, not an outage", () => {
    expect(isAbortedNavigationError({ code: "ERR_ABORTED" })).toBe(true)
    expect(isAbortedNavigationError({ errno: -3 })).toBe(true)
    expect(isAbortedNavigationError(new Error("ERR_ABORTED (-3) loading 'https://example.com'"))).toBe(true)
    expect(isAbortedNavigationError(new Error("ERR_CONNECTION_REFUSED (-102)"))).toBe(false)
  })

  test("accepts only the narrow offline recovery actions", () => {
    expect(parseUnsignedLoginAction("unsigned-login://retry")).toEqual({ type: "retry" })
    expect(parseUnsignedLoginAction("unsigned-login://save-proxy?port=7897")).toEqual({
      type: "save-proxy",
      port: 7897,
    })
    expect(parseUnsignedLoginAction("unsigned-login://clear-proxy")).toEqual({ type: "clear-proxy" })

    const blocked = [
      "unsigned-login://save-proxy?port=0",
      "unsigned-login://save-proxy?port=65536",
      "unsigned-login://save-proxy?port=7897&next=https://evil.example",
      "unsigned-login://retry?next=1",
      "unsigned-login://user:secret@retry",
      "https://newapi.54-249-214-114.sslip.io/sign-in",
    ]
    expect(blocked.map(parseUnsignedLoginAction)).toEqual(blocked.map(() => undefined))
  })

  test("escapes connection errors before rendering the local recovery page", () => {
    const html = unsignedLoginFallbackHTML({ message: '<img src=x onerror="alert(1)">', proxyPort: 7897 })
    expect(html).not.toContain('<img src=x onerror="alert(1)">')
    expect(html).toContain("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;")
    expect(html).toContain('value="7897"')
  })

  test("rebrands only display text on the deployed origin and survives SPA rerenders", async () => {
    const window = new GlobalWindow({ url: UNSIGNED_LOGIN_URL })
    window.document.write(`<!doctype html>
      <html>
        <head><title>unsigned 中转站</title></head>
        <body>
          <h1>登录 unsigned 中转站</h1>
          <div id="spa"></div>
          <form action="/api/user/login" method="post">
            <input name="provider" value="unsigned" />
            <textarea name="note">unsigned 中转站</textarea>
          </form>
          <script>window.remoteBrand = "unsigned 中转站"</script>
        </body>
      </html>`)

    expect(runBrandScript(window)).toBe(true)
    expect(window.document.title).toBe(UNSIGNED_LOGIN_DISPLAY_BRAND)
    expect(window.document.querySelector("h1")?.textContent).toBe(`登录 ${UNSIGNED_LOGIN_DISPLAY_BRAND}`)
    expect(window.document.querySelector("form")?.getAttribute("action")).toBe("/api/user/login")
    expect(window.document.querySelector("input")?.getAttribute("value")).toBe("unsigned")
    expect(window.document.querySelector("textarea")?.textContent).toBe("unsigned 中转站")
    expect(window.document.querySelector("script")?.textContent).toContain('"unsigned 中转站"')

    const spa = window.document.querySelector("#spa")
    if (!spa) throw new Error("Missing SPA fixture")
    spa.innerHTML = "<span>unsigned 中转站</span>"
    await window.happyDOM.whenAsyncComplete()
    expect(spa.textContent).toBe(UNSIGNED_LOGIN_DISPLAY_BRAND)
    window.close()
  })

  test("does not rebrand a lookalike origin", () => {
    const window = new GlobalWindow({ url: "https://newapi.54-249-214-114.sslip.io.evil.example/sign-in" })
    window.document.write("<title>unsigned 中转站</title><h1>unsigned 中转站</h1>")

    expect(runBrandScript(window)).toBe(false)
    expect(window.document.title).toBe("unsigned 中转站")
    expect(window.document.querySelector("h1")?.textContent).toBe("unsigned 中转站")
    window.close()
  })
})

function runBrandScript(window: GlobalWindow) {
  return Function(
    "globalThis",
    "location",
    "document",
    "Node",
    "NodeFilter",
    "MutationObserver",
    `return ${unsignedLoginBrandScript()}`,
  )(window, window.location, window.document, window.Node, window.NodeFilter, window.MutationObserver)
}
