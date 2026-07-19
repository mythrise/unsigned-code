import { describe, expect, test } from "bun:test"
import { UNSIGNED_ORIGIN, UNSIGNED_PAGES, classifyUnsignedNavigation, isUnsignedPage } from "./unsigned-window-policy"

describe("unsigned account window policy", () => {
  test("accepts only the account IPC page identifiers", () => {
    expect(["console", "models", "docs", "keys"].every(isUnsignedPage)).toBe(true)
    expect(["", "dashboard", "agents", "__proto__", 1, null].some(isUnsignedPage)).toBe(false)
  })

  test("keeps initial page paths on the unsigned origin", () => {
    expect(Object.values(UNSIGNED_PAGES).map((page) => new URL(page.path, UNSIGNED_ORIGIN).origin)).toEqual(
      Object.values(UNSIGNED_PAGES).map(() => UNSIGNED_ORIGIN),
    )
  })

  test("allows arbitrary routes only on the exact unsigned HTTPS origin", () => {
    expect(classifyUnsignedNavigation(`${UNSIGNED_ORIGIN}/dashboard?tab=usage#today`)).toEqual({
      kind: "internal",
      url: `${UNSIGNED_ORIGIN}/dashboard?tab=usage#today`,
    })
    expect(classifyUnsignedNavigation(`${UNSIGNED_ORIGIN}:443/docs`)).toEqual({
      kind: "internal",
      url: `${UNSIGNED_ORIGIN}/docs`,
    })
  })

  test("sends ordinary external HTTP links to the system browser", () => {
    expect(classifyUnsignedNavigation("https://example.com/guide")).toEqual({
      kind: "external",
      url: "https://example.com/guide",
    })
    expect(classifyUnsignedNavigation("http://example.com/guide")).toEqual({
      kind: "external",
      url: "http://example.com/guide",
    })
  })

  test("blocks origin lookalikes, unsafe schemes, credentials, and malformed URLs", () => {
    const blocked = [
      "http://newapi.54-249-214-114.sslip.io/dashboard",
      "https://newapi.54-249-214-114.sslip.io.evil.example/dashboard",
      "https://newapi.54-249-214-114.sslip.io:444/dashboard",
      "https://user:secret@newapi.54-249-214-114.sslip.io/dashboard",
      "javascript:alert(1)",
      "file:///etc/passwd",
      "data:text/html,hello",
      "unsigned://dashboard",
      "/dashboard",
      "not a url",
    ]

    expect(blocked.map(classifyUnsignedNavigation)).toEqual(blocked.map(() => ({ kind: "blocked" })))
  })
})
