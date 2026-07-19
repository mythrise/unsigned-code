import { describe, expect, test } from "bun:test"
import { destroyedWindowURL, safeWebContentsURL, safeWindowURL } from "./window-state"

describe("desktop window URL logging", () => {
  test("removes query strings and fragments from live window URLs", () => {
    const webContents = {
      isDestroyed: () => false,
      getURL: () => "oc://renderer/index.html?token=secret#session/one",
    }
    expect(safeWebContentsURL(webContents)).toBe("oc://renderer/index.html")
    expect(safeWindowURL({ isDestroyed: () => false, webContents })).toBe("oc://renderer/index.html")
  })

  test("does not call getURL for destroyed windows", () => {
    const webContents = {
      isDestroyed: () => true,
      getURL: () => {
        throw new Error("must not run")
      },
    }
    expect(safeWebContentsURL(webContents)).toBe(destroyedWindowURL)
    expect(safeWindowURL({ isDestroyed: () => true, webContents })).toBe(destroyedWindowURL)
  })
})
