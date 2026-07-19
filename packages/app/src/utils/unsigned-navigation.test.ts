import { describe, expect, test } from "bun:test"
import {
  consumeUnsignedReturnPath,
  isUnsignedReturnPath,
  openUnsignedResource,
  rememberUnsignedReturnPath,
  unsignedReturnPath,
} from "./unsigned-navigation"

function memoryStorage() {
  const values = new Map<string, string>()
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  }
}

describe("unsigned resource navigation", () => {
  test("remembers the exact workspace route and consumes it once", () => {
    const storage = memoryStorage()
    rememberUnsignedReturnPath(
      {
        pathname: "/cHJvamVjdA/session/session-1",
        search: "?tab=review",
        hash: "#message-2",
      },
      storage,
    )

    expect(consumeUnsignedReturnPath(storage)).toBe("/cHJvamVjdA/session/session-1?tab=review#message-2")
    expect(consumeUnsignedReturnPath(storage)).toBe("/")
  })

  test("does not replace the workspace route while moving through unsigned pages", () => {
    const storage = memoryStorage()
    rememberUnsignedReturnPath({ pathname: "/project/session/1", search: "", hash: "" }, storage)
    rememberUnsignedReturnPath({ pathname: "/unsigned/models", search: "", hash: "" }, storage)

    expect(consumeUnsignedReturnPath(storage)).toBe("/project/session/1")
  })

  test("opens a resource through the shared entry point and records its caller", () => {
    const storage = memoryStorage()
    const navigations: string[] = []

    openUnsignedResource(
      (href) => navigations.push(href),
      { pathname: "/project/session/2", search: "?review=1", hash: "" },
      "keys",
      storage,
    )

    expect(navigations).toEqual(["/unsigned/keys"])
    expect(consumeUnsignedReturnPath(storage)).toBe("/project/session/2?review=1")
  })

  test("rejects external, protocol-relative and unsigned destinations", () => {
    expect(isUnsignedReturnPath("https://example.com/session")).toBe(false)
    expect(isUnsignedReturnPath("//example.com/session")).toBe(false)
    expect(isUnsignedReturnPath("/unsigned/keys")).toBe(false)
    expect(unsignedReturnPath({ pathname: "/unsigned/models", search: "", hash: "" })).toBeUndefined()
  })
})
