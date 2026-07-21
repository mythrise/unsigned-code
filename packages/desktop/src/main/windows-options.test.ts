import { describe, expect, test } from "bun:test"
import { nativeWindowFrameOptions, titlebarOverlay, WINDOWS_TITLEBAR_HEIGHT } from "./windows-options"

describe("Windows native window options", () => {
  test("keeps transparent titlebar controls aligned with zoom and theme", () => {
    expect(titlebarOverlay({ mode: "light" }, 1.25, "dark")).toEqual({
      color: "#00000000",
      symbolColor: "black",
      height: Math.round(WINDOWS_TITLEBAR_HEIGHT * 1.25),
    })
    expect(titlebarOverlay({}, 0.25, "dark").symbolColor).toBe("white")
    expect(titlebarOverlay({}, 0.25, "dark").height).toBe(WINDOWS_TITLEBAR_HEIGHT)
  })

  test("uses a frameless native Windows titlebar and preserves macOS traffic lights", () => {
    expect(nativeWindowFrameOptions("win32", "dark")).toMatchObject({
      frame: false,
      titleBarStyle: "hidden",
      titleBarOverlay: { color: "#00000000", symbolColor: "white", height: WINDOWS_TITLEBAR_HEIGHT },
    })
    expect(nativeWindowFrameOptions("darwin", "light")).toEqual({
      titleBarStyle: "hidden",
      trafficLightPosition: { x: 14, y: 14 },
    })
    expect(nativeWindowFrameOptions("linux", "dark")).toEqual({})
  })
})
