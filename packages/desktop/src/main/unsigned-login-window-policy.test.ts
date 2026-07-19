import { describe, expect, test } from "bun:test"
import {
  UNSIGNED_LOGIN_URL,
  isAbortedNavigationError,
  parseUnsignedLoginAction,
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
})
