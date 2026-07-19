import { describe, expect, test } from "bun:test"
import { Schema } from "effect"
import {
  UNSIGNED_SKIN_MAX_REFERENCE_BASE64_LENGTH,
  UnsignedSkinGenerateInput,
} from "@/server/routes/instance/httpapi/groups/experimental"

const decode = Schema.decodeUnknownSync(UnsignedSkinGenerateInput)

describe("experimental unsigned skin request", () => {
  test("accepts a text-only request and a valid reference image", () => {
    expect(
      decode({
        prompt: "draw a dark workspace",
        referenceImage: { mediaType: "image/jpeg", base64: "YWJj" },
      }),
    ).toEqual({
      prompt: "draw a dark workspace",
      referenceImage: { mediaType: "image/jpeg", base64: "YWJj" },
    })
  })

  test("rejects unsupported media types and malformed base64", () => {
    expect(() =>
      decode({ prompt: "draw a dark workspace", referenceImage: { mediaType: "image/svg+xml", base64: "YWJj" } }),
    ).toThrow()
    expect(() =>
      decode({ prompt: "draw a dark workspace", referenceImage: { mediaType: "image/png", base64: "YW=Jj" } }),
    ).toThrow()
    expect(() =>
      decode({ prompt: "draw a dark workspace", referenceImage: { mediaType: "image/png", base64: "AAAA==" } }),
    ).toThrow()
  })

  test("bounds prompt and reference payload sizes before handler execution", () => {
    expect(() => decode({ prompt: "x" })).toThrow()
    expect(() => decode({ prompt: "x".repeat(4_001) })).toThrow()
    expect(() =>
      decode({
        prompt: "draw a dark workspace",
        referenceImage: { mediaType: "image/png", base64: "A".repeat(UNSIGNED_SKIN_MAX_REFERENCE_BASE64_LENGTH + 1) },
      }),
    ).toThrow()
  })
})
