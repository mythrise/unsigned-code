import { describe, expect, test } from "bun:test"
import type { UnsignedTokenSummary } from "@/context/platform"
import {
  formatUnsignedQuota,
  unsignedQuotaUsageRatio,
  unsignedTokenDraft,
  unsignedTokenMutation,
  upsertUnsignedProjectQuotaDraft,
} from "./unsigned-keys-model"

const token: UnsignedTokenSummary = {
  id: 7,
  name: "Claude Code",
  keyMask: "sk-unsigned-****1234",
  enabled: true,
  internal: false,
  expiresAt: "2027-02-03T23:59:59.999Z",
  day: { limitUSD: 3, usedUSD: 1.5 },
  week: { limitUSD: null },
  month: { limitUSD: 42 },
  projects: [
    {
      projectID: "project-1",
      projectName: "Workbench",
      day: { limitUSD: 1 },
      week: { limitUSD: 5 },
      month: { limitUSD: null },
    },
  ],
}

describe("unsigned API key drafts", () => {
  test("round-trips editable limits without carrying usage counters", () => {
    const result = unsignedTokenMutation(unsignedTokenDraft(token))
    expect(result.error).toBeUndefined()
    expect(result.input).toEqual({
      name: "Claude Code",
      enabled: true,
      expiresAt: "2027-02-03T23:59:59.999Z",
      day: { limitUSD: 3 },
      week: { limitUSD: null },
      month: { limitUSD: 42 },
      projects: [
        {
          projectID: "project-1",
          projectName: "Workbench",
          day: { limitUSD: 1 },
          week: { limitUSD: 5 },
          month: { limitUSD: null },
        },
      ],
    })
  })

  test("treats blank quota fields as unlimited and zero as a valid hard stop", () => {
    const draft = unsignedTokenDraft()
    draft.name = "Codex"
    draft.day = ""
    draft.week = "0"
    draft.month = "12.50"
    expect(unsignedTokenMutation(draft).input).toMatchObject({
      day: { limitUSD: null },
      week: { limitUSD: 0 },
      month: { limitUSD: 12.5 },
    })
  })

  test("rejects invalid limits, dates, and duplicate project scopes", () => {
    const negative = unsignedTokenDraft(token)
    negative.day = "-1"
    expect(unsignedTokenMutation(negative).error).toContain("大于或等于 0")

    const date = unsignedTokenDraft(token)
    date.expiresAt = "not-a-date"
    expect(unsignedTokenMutation(date).error).toBe("到期日期无效。")

    const normalizedDate = unsignedTokenDraft(token)
    normalizedDate.expiresAt = "2027-02-31"
    expect(unsignedTokenMutation(normalizedDate).error).toBe("到期日期无效。")

    const duplicate = unsignedTokenDraft(token)
    duplicate.projects.push({ ...duplicate.projects[0] })
    expect(unsignedTokenMutation(duplicate).error).toContain("额度重复")

    const longName = unsignedTokenDraft(token)
    longName.name = "x".repeat(51)
    expect(unsignedTokenMutation(longName).error).toContain("50")
  })

  test("adds a project quota draft only once", () => {
    const first = upsertUnsignedProjectQuotaDraft([], { projectID: "p1", projectName: "One" })
    const second = upsertUnsignedProjectQuotaDraft(first, { projectID: "p1", projectName: "Renamed" })
    expect(second).toBe(first)
    expect(second).toEqual([{ projectID: "p1", projectName: "One", day: "", week: "", month: "" }])
  })
})

describe("unsigned API key quota presentation", () => {
  test("formats limits and clamps usage progress", () => {
    expect(formatUnsignedQuota({ limitUSD: null })).toBe("不限")
    expect(formatUnsignedQuota({ limitUSD: 12.5 })).toBe("$12.5")
    expect(unsignedQuotaUsageRatio({ limitUSD: 10, usedUSD: 4 })).toBe(0.4)
    expect(unsignedQuotaUsageRatio({ limitUSD: 10, usedUSD: 20 })).toBe(1)
    expect(unsignedQuotaUsageRatio({ limitUSD: null, usedUSD: 2 })).toBeUndefined()
  })
})
