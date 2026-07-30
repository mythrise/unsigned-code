import { describe, expect, test } from "bun:test"
import {
  authorizeOpenLink,
  classifyRendererNavigation,
  isTrustedRendererHtmlUrl,
  isTrustedRendererUrl,
  resolveRendererDevUrl,
} from "./navigation-policy"

const packaged = null
const dev = "http://localhost:5173/app/"

describe("desktop renderer navigation policy", () => {
  test("never enables the development origin in a packaged app", () => {
    expect(resolveRendererDevUrl(true, dev)).toBeNull()
    expect(resolveRendererDevUrl(false, dev)).toBe(dev)
    expect(resolveRendererDevUrl(false, undefined)).toBeNull()
    expect(isTrustedRendererUrl("oc://renderer/index.html", resolveRendererDevUrl(true, dev))).toBe(true)
    expect(isTrustedRendererUrl("http://localhost:5173/", resolveRendererDevUrl(true, dev))).toBe(false)
  })

  test("trusts only the packaged renderer origin", () => {
    expect(isTrustedRendererUrl("oc://renderer/index.html", packaged)).toBe(true)
    expect(isTrustedRendererUrl("oc://renderer/projects/one?tab=files#readme", packaged)).toBe(true)
    expect(isTrustedRendererHtmlUrl("oc://renderer/index.html?theme=dark", packaged)).toBe(true)
    expect(isTrustedRendererHtmlUrl("oc://renderer/assets/app.js", packaged)).toBe(false)

    expect(isTrustedRendererUrl("oc://renderer.evil.example/index.html", packaged)).toBe(false)
    expect(isTrustedRendererUrl("oc://renderer:444/index.html", packaged)).toBe(false)
    expect(isTrustedRendererUrl("oc://user@renderer/index.html", packaged)).toBe(false)
  })

  test("trusts the exact development origin and no lookalikes", () => {
    expect(isTrustedRendererUrl("http://localhost:5173/", dev)).toBe(true)
    expect(isTrustedRendererUrl("http://localhost:5173/another/path#hash", dev)).toBe(true)
    expect(isTrustedRendererUrl("oc://renderer/index.html", dev)).toBe(false)
    expect(isTrustedRendererUrl("blob:http://localhost:5173/8f4e", dev)).toBe(false)
    expect(isTrustedRendererUrl("http://localhost:5174/", dev)).toBe(false)
    expect(isTrustedRendererUrl("https://localhost:5173/", dev)).toBe(false)
    expect(isTrustedRendererUrl("http://localhost.evil.example:5173/", dev)).toBe(false)
    expect(isTrustedRendererUrl("http://user@localhost:5173/", dev)).toBe(false)
  })

  test("keeps trusted navigation internal and sends ordinary web links external", () => {
    expect(classifyRendererNavigation("oc://renderer/index.html#settings", packaged)).toEqual({
      kind: "internal",
      url: "oc://renderer/index.html#settings",
    })
    expect(classifyRendererNavigation("http://localhost:5173/settings", dev)).toEqual({
      kind: "internal",
      url: "http://localhost:5173/settings",
    })
    expect(classifyRendererNavigation("https://example.com/docs", packaged)).toEqual({
      kind: "external",
      url: "https://example.com/docs",
    })
    expect(classifyRendererNavigation("http://example.com/docs", packaged)).toEqual({
      kind: "external",
      url: "http://example.com/docs",
    })
  })

  test("blocks unsafe schemes, credentials, and malformed URLs", () => {
    const blocked = [
      "file:///etc/passwd",
      "data:text/html,hello",
      "javascript:alert(1)",
      "unsigned://settings",
      "C:\\Users\\测试 User\\project\\readme.md",
      "https://user:secret@example.com/private",
      "/relative/path",
      "not a url",
      "",
    ]

    expect(blocked.map((url) => classifyRendererNavigation(url, packaged))).toEqual(
      blocked.map(() => ({ kind: "blocked" })),
    )
  })

  test("authorizes open-link only from a registered main renderer frame", () => {
    const valid = {
      target: "https://example.com/docs",
      frameUrl: "oc://renderer/index.html",
      isMainFrame: true,
      hasRegisteredWindow: true,
    }
    expect(authorizeOpenLink(valid, packaged)).toBe("https://example.com/docs")
    expect(authorizeOpenLink({ ...valid, hasRegisteredWindow: false }, packaged)).toBeUndefined()
    expect(authorizeOpenLink({ ...valid, isMainFrame: false }, packaged)).toBeUndefined()
    expect(authorizeOpenLink({ ...valid, frameUrl: "https://evil.example/app" }, packaged)).toBeUndefined()
    expect(authorizeOpenLink({ ...valid, target: "file:///etc/passwd" }, packaged)).toBeUndefined()
    expect(authorizeOpenLink({ ...valid, target: "https://user@example.com/private" }, packaged)).toBeUndefined()
  })
})
