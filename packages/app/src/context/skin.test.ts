import { describe, expect, test } from "bun:test"
import { UNSIGNED_SKIN_PRESETS, skinBackgroundStyle, type UnsignedSkin } from "./skin"

const base = (overrides: Partial<UnsignedSkin>): UnsignedSkin => ({
  id: "custom",
  name: "Custom",
  source: "upload",
  background: "data:image/png;base64,YWJj",
  ...overrides,
})

describe("skinBackgroundStyle", () => {
  test("uses the compile-time preset value instead of trusting a persisted string", () => {
    expect(
      skinBackgroundStyle(base({ id: "unsigned", source: "preset", background: 'url("javascript:alert(1)")' })),
    ).toBe(UNSIGNED_SKIN_PRESETS[0].background)
  })

  test("falls back safely for malformed custom image data", () => {
    expect(skinBackgroundStyle(base({ background: "url(https://attacker.invalid/payload)" }))).toBe(
      UNSIGNED_SKIN_PRESETS[0].background,
    )
  })

  test("quotes an allow-listed data URL for CSS", () => {
    expect(skinBackgroundStyle(base({}))).toBe('url("data:image/png;base64,YWJj")')
  })
})
