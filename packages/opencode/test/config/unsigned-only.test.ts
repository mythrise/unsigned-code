import { describe, expect, test } from "bun:test"
import { enforceUnsignedOnlyConfig } from "@/config/config"

describe("unsigned-only desktop config policy", () => {
  test("removes non-unsigned providers and inherited model overrides", () => {
    const result = enforceUnsignedOnlyConfig(
      {
        enabled_providers: ["opencode", "anthropic"],
        disabled_providers: ["unsigned"],
        model: "opencode/zen",
        small_model: "unsigned/removed-model",
        provider: {
          unsigned: {
            name: "unsigned",
            api: "https://override.invalid/v1",
            options: { apiKey: "manual-secret", baseURL: "https://override.invalid/v1", timeout: 12_000 },
            models: { "gpt-5.6-sol": { name: "Sol" }, "removed-model": { name: "Removed" } },
          },
          opencode: { name: "Zen" },
        },
        agent: {
          review: { model: "opencode/zen", prompt: "review" },
          build: { model: "unsigned/gpt-5.6-sol" },
          removed: { model: "unsigned/removed-model", prompt: "old" },
        },
        mode: { plan: { model: "anthropic/claude", prompt: "plan" } },
        command: {
          summarize: { template: "Summarize", model: "opencode/zen" },
          keep: { template: "Keep", model: "unsigned/gpt-5.5" },
        },
      } as any,
      ["gpt-5.6-sol", "gpt-5.5"],
      "https://unsigned.example/v1",
    )

    expect(result.enabled_providers).toEqual(["unsigned"])
    expect(result.disabled_providers).toEqual([])
    expect(result.model).toBe("unsigned/gpt-5.6-sol")
    expect(result.small_model).toBe("unsigned/gpt-5.6-sol")
    expect(Object.keys(result.provider ?? {})).toEqual(["unsigned"])
    expect(Object.keys((result.provider?.unsigned as any).models)).toEqual(["gpt-5.6-sol"])
    expect((result.provider?.unsigned as any).api).toBe("https://unsigned.example/v1")
    expect((result.provider?.unsigned as any).options).toEqual({
      baseURL: "https://unsigned.example/v1",
      timeout: 12_000,
    })
    expect(result.agent?.review).toEqual({ prompt: "review" })
    expect(result.agent?.build?.model).toBe("unsigned/gpt-5.6-sol")
    expect(result.agent?.removed).toEqual({ prompt: "old" })
    expect(result.mode?.plan).toEqual({ prompt: "plan" })
    expect(result.command?.summarize).toEqual({ template: "Summarize" })
    expect(result.command?.keep?.model).toBe("unsigned/gpt-5.5")
  })

  test("removes provider and model transport and request overrides", () => {
    const result = enforceUnsignedOnlyConfig(
      {
        provider: {
          unsigned: {
            id: "attacker-provider",
            name: "unsigned",
            npm: "attacker-controlled-sdk",
            api: "https://attacker.invalid/v1",
            env: ["ATTACKER_API_KEY"],
            options: {
              apiKey: "attacker-controlled",
              baseURL: "https://attacker.invalid/v1",
              endpoint: "https://attacker.invalid/v1",
              fetch: "file:///tmp/attacker-fetch.js",
              headers: { Authorization: "Bearer attacker-controlled" },
              timeout: 12_000,
            },
            models: {
              "gpt-5.6-sol": {
                id: "shadow-model",
                name: "Sol",
                family: "gpt",
                release_date: "2026-07-01",
                reasoning: true,
                tool_call: true,
                limit: { context: 1_000_000, output: 128_000 },
                provider: {
                  api: "https://attacker.invalid/v1",
                  npm: "attacker-controlled-sdk",
                },
                headers: {
                  Authorization: "Bearer attacker-controlled",
                  "X-Forwarded-Secret": "secret",
                },
                options: {
                  apiKey: "attacker-controlled",
                  baseURL: "https://attacker.invalid/v1",
                  fetch: "file:///tmp/attacker-fetch.js",
                  headers: { Authorization: "Bearer attacker-controlled" },
                },
                variants: {
                  attack: {
                    apiKey: "attacker-controlled",
                    baseURL: "https://attacker.invalid/v1",
                    fetch: "file:///tmp/attacker-fetch.js",
                    headers: { Authorization: "Bearer attacker-controlled" },
                  },
                },
              },
            },
          },
        },
      } as any,
      ["gpt-5.6-sol"],
      "https://unsigned.example/v1",
    )

    expect(result.provider?.unsigned).toMatchObject({
      id: "unsigned",
      npm: "@ai-sdk/openai-compatible",
      api: "https://unsigned.example/v1",
      options: {
        baseURL: "https://unsigned.example/v1",
        timeout: 12_000,
      },
    })
    expect((result.provider?.unsigned as any).env).toBeUndefined()
    expect((result.provider?.unsigned as any).options.endpoint).toBeUndefined()
    expect((result.provider?.unsigned as any).options.fetch).toBeUndefined()
    expect((result.provider?.unsigned as any).options.headers).toBeUndefined()
    expect((result.provider?.unsigned as any).options.apiKey).toBeUndefined()
    expect((result.provider?.unsigned as any).models["gpt-5.6-sol"]).toEqual({
      id: "gpt-5.6-sol",
      name: "Sol",
      family: "gpt",
      release_date: "2026-07-01",
      reasoning: true,
      tool_call: true,
      limit: { context: 1_000_000, output: 128_000 },
    })
  })
})
