import { describe, expect, test } from "bun:test"
import { applyProxyPortToEnv, normalizeProxyPort } from "./proxy-port"

describe("unsigned proxy port", () => {
  test("accepts an empty value or a valid TCP port", () => {
    expect(normalizeProxyPort(7890)).toBe(7890)
    expect(normalizeProxyPort("1080")).toBe(1080)
    expect(normalizeProxyPort("")).toBeNull()
    expect(normalizeProxyPort(null)).toBeNull()
  })

  test("rejects invalid ports", () => {
    for (const value of [0, 65_536, 12.5, "abc"]) {
      expect(() => normalizeProxyPort(value)).toThrow()
    }
  })

  test("applies the loopback proxy to both uppercase and lowercase env keys", () => {
    const env: Record<string, string | undefined> = {}
    expect(applyProxyPortToEnv(7890, env)).toBe("http://127.0.0.1:7890")
    expect(env).toEqual({
      HTTP_PROXY: "http://127.0.0.1:7890",
      HTTPS_PROXY: "http://127.0.0.1:7890",
      ALL_PROXY: "http://127.0.0.1:7890",
      http_proxy: "http://127.0.0.1:7890",
      https_proxy: "http://127.0.0.1:7890",
      all_proxy: "http://127.0.0.1:7890",
    })
  })
})
