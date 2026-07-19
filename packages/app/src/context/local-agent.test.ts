import { describe, expect, test } from "bun:test"
import { hasCustomAgent, resolveAgent, shouldShowAgentSelector } from "./local-agent"

describe("hasCustomAgent", () => {
  test("detects explicitly custom agents", () => {
    expect(hasCustomAgent([{ native: true }, { native: false }])).toBe(true)
  })

  test("ignores built-in and unclassified agents", () => {
    expect(hasCustomAgent([{ native: true }, {}])).toBe(false)
  })
})

describe("shouldShowAgentSelector", () => {
  test("keeps the selector hidden for a regular workspace by default", () => {
    expect(
      shouldShowAgentSelector({
        showCustomAgents: false,
        unsignedProvider: false,
        agents: [{ native: true }],
      }),
    ).toBe(false)
  })

  test("shows the selector for unsigned workspaces before a cluster exists", () => {
    expect(
      shouldShowAgentSelector({
        showCustomAgents: false,
        unsignedProvider: true,
        agents: [{ native: true }],
      }),
    ).toBe(true)
  })

  test("preserves the existing custom-agent setting and detection", () => {
    expect(
      shouldShowAgentSelector({
        showCustomAgents: true,
        unsignedProvider: false,
        agents: [{ native: true }],
      }),
    ).toBe(true)
    expect(
      shouldShowAgentSelector({
        showCustomAgents: false,
        unsignedProvider: false,
        agents: [{ native: false }],
      }),
    ).toBe(true)
  })
})

describe("resolveAgent", () => {
  const agents = [{ name: "plan" }, { name: "build" }, { name: "custom" }]

  test("uses the requested available agent", () => {
    expect(resolveAgent(agents, "custom")?.name).toBe("custom")
  })

  test("defaults to build", () => {
    expect(resolveAgent(agents)?.name).toBe("build")
    expect(resolveAgent(agents, "missing")?.name).toBe("build")
  })

  test("uses the first agent when build is unavailable", () => {
    expect(resolveAgent([{ name: "custom" }], "missing")?.name).toBe("custom")
  })
})
