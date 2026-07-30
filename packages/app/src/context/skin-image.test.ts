import { describe, expect, test } from "bun:test"
import {
  SKIN_MAX_DATA_URL_BYTES,
  dataUrlParts,
  isSupportedSkinMime,
  skinMimeFromName,
  validateSkinFile,
} from "./skin-image"

describe("skin image validation", () => {
  test("accepts supported MIME types and extension-only picker results", () => {
    expect(isSupportedSkinMime("image/png", "cover.png")).toBe(true)
    expect(isSupportedSkinMime("", "cover.webp")).toBe(true)
    expect(isSupportedSkinMime("application/octet-stream", "cover.jpg")).toBe(true)
    expect(skinMimeFromName("COVER.JPEG")).toBe("image/jpeg")
    expect(skinMimeFromName("C:\\Users\\测试 User\\Pictures\\银黑 skin.PNG")).toBe("image/png")
  })

  test("does not let an unsupported declared MIME hide behind an extension", () => {
    expect(isSupportedSkinMime("image/svg+xml", "cover.png")).toBe(false)
    expect(validateSkinFile({ size: 10, type: "image/gif", name: "cover.png" })).toContain("PNG")
  })

  test("enforces empty and oversized file limits", () => {
    expect(validateSkinFile({ size: 0, type: "image/png", name: "cover.png" })).toContain("为空")
    expect(validateSkinFile({ size: 50 * 1024 * 1024 + 1, type: "image/png", name: "cover.png" })).toContain("50 MB")
    expect(validateSkinFile({ size: 10, type: "image/png", name: "cover.png" })).toBeUndefined()
  })
})

describe("dataUrlParts", () => {
  test("normalizes image/jpg and returns the base64 payload", () => {
    expect(dataUrlParts("data:image/jpg;base64,YWJj")).toEqual({ mediaType: "image/jpeg", base64: "YWJj" })
  })

  test("rejects malformed base64 and non-image data URLs", () => {
    expect(dataUrlParts("data:text/plain;base64,YWJj")).toBeUndefined()
    expect(dataUrlParts("data:image/png;base64,YW=Jj")).toBeUndefined()
    expect(dataUrlParts("data:image/png;base64,AAAA==")).toBeUndefined()
    expect(dataUrlParts("data:image/png;base64,")).toBeUndefined()
    expect(dataUrlParts("data:image/png;base64,A")).toBeUndefined()
  })

  test("caps persisted and API-bound image data", () => {
    const tooLarge = `data:image/png;base64,${"A".repeat(SKIN_MAX_DATA_URL_BYTES)}`
    expect(dataUrlParts(tooLarge)).toBeUndefined()
  })
})
