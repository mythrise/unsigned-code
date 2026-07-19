import { describe, expect, test } from "bun:test"
import { resolveDesktopLastActiveUrl, shouldPersistDesktopRoute } from "./desktop-route-state"

describe("desktop last-active route", () => {
  test("keeps workspace, draft and home routes", () => {
    expect(shouldPersistDesktopRoute("/")).toBe(true)
    expect(shouldPersistDesktopRoute("/new-session?draftId=one")).toBe(true)
    expect(shouldPersistDesktopRoute("/project/session/session-1#message-2")).toBe(true)
  })

  test("does not replace the workspace with a transient unsigned resource page", () => {
    expect(shouldPersistDesktopRoute("/unsigned")).toBe(false)
    expect(shouldPersistDesktopRoute("/unsigned/models")).toBe(false)
    expect(shouldPersistDesktopRoute("/unsigned/keys?tab=limits")).toBe(false)
  })

  test("does not restore stale resource or unsafe routes from an older build", () => {
    expect(resolveDesktopLastActiveUrl("/unsigned/skins")).toBe("/")
    expect(resolveDesktopLastActiveUrl("//example.com/path")).toBe("/")
    expect(resolveDesktopLastActiveUrl("https://example.com/path")).toBe("/")
    expect(resolveDesktopLastActiveUrl("/project/session/1")).toBe("/project/session/1")
  })
})
