import { describe, expect, test } from "bun:test"
import { parseProxyPortInput } from "./proxy-port-setting"

describe("proxy port input", () => {
  test("allows an empty value to disable the proxy", () => {
    expect(parseProxyPortInput("  ")).toEqual({ valid: true, port: null })
  })

  test("accepts the full valid port range", () => {
    expect(parseProxyPortInput("1")).toEqual({ valid: true, port: 1 })
    expect(parseProxyPortInput("65535")).toEqual({ valid: true, port: 65_535 })
  })

  test("rejects invalid and out-of-range values", () => {
    expect(parseProxyPortInput("0").valid).toBe(false)
    expect(parseProxyPortInput("65536").valid).toBe(false)
    expect(parseProxyPortInput("1.5").valid).toBe(false)
    expect(parseProxyPortInput("abc").valid).toBe(false)
  })
})
