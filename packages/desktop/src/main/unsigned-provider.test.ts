import { describe, expect, test } from "bun:test"
import {
  UNSIGNED_BASE_URL,
  UNSIGNED_FALLBACK_MODEL_IDS,
  UNSIGNED_PRICING_URL,
  applyUnsignedRuntimeGuards,
  buildUnsignedConfigContent,
  mergeUnsignedProviderConfig,
  modelsFromPricing,
} from "./unsigned-provider"

describe("unsigned provider startup config", () => {
  test("defines the complete fixed selectable catalog", () => {
    expect([...UNSIGNED_FALLBACK_MODEL_IDS]).toEqual([
      "codex-auto-review",
      "gemini-3-flash-agent",
      "gemini-pro-agent",
      "gpt-5.4",
      "gpt-5.4-mini",
      "gpt-5.5",
      "gpt-5.6-luna",
      "gpt-5.6-sol",
      "gpt-5.6-terra",
      "grok-4.5",
      "grok-composer-2.5-fast",
    ])
  })

  test("hard-disables upstream sharing and external plugins in the unsigned runtime", () => {
    const env = { OPENCODE_DISABLE_SHARE: "0" }
    applyUnsignedRuntimeGuards(env)
    expect(env).toEqual({
      OPENCODE_DISABLE_SHARE: "1",
      OPENCODE_PURE: "1",
      OPENCODE_UNSIGNED_ONLY: "1",
    })
  })

  test("keeps the fixed selectable catalog when pricing is partial", () => {
    const models = modelsFromPricing({
      success: true,
      data: [
        { model_name: "gpt-5.6-sol", supported_endpoint_types: ["openai"] },
        { model_name: "image-only", supported_endpoint_types: ["image-generation"] },
        { model_name: "gpt-image-2", supported_endpoint_types: ["openai"] },
        { model_name: " gpt-5.5 " },
        { model_name: "gpt-5.5" },
        { model_name: "unlisted-model" },
      ],
    })

    expect(Object.keys(models)).toEqual([...UNSIGNED_FALLBACK_MODEL_IDS])
    expect(models).toMatchObject({
      "codex-auto-review": {
        name: "codex-auto-review",
        reasoning: true,
        tool_call: true,
        limit: { context: 200_000, output: 64_000 },
      },
      "gpt-5.6-sol": {
        name: "gpt-5.6-sol",
        reasoning: true,
        tool_call: true,
        limit: { context: 1_000_000, output: 128_000 },
      },
      "gpt-5.5": {
        name: "gpt-5.5",
        reasoning: true,
        tool_call: true,
        limit: { context: 400_000, output: 128_000 },
      },
      "gemini-pro-agent": {
        name: "gemini-pro-agent",
        reasoning: true,
        tool_call: true,
        limit: { context: 200_000, output: 64_000 },
      },
    })
    expect(() => modelsFromPricing({ data: [{ model_name: "gpt-image-2" }] })).toThrow(
      "contains no selectable OpenAI-compatible models",
    )
  })

  test("locks desktop model references and credentials to the unsigned catalog", () => {
    const merged = mergeUnsignedProviderConfig(
      JSON.stringify({
        share: "auto",
        model: "other/model",
        small_model: "opencode/zen",
        enabled_providers: ["other"],
        disabled_providers: ["unsigned"],
        agent: {
          reviewer: { model: "unsigned/gpt-5.5" },
          legacy: { model: "other/model" },
        },
        command: { summarize: { template: "Summarize", model: "opencode/zen" } },
        provider: {
          other: { name: "Other" },
          unsigned: {
            name: "custom name",
            npm: "custom-package",
            env: ["ATTACKER_API_KEY"],
            headers: { Authorization: "Bearer secret" },
            options: {
              apiKey: "secret",
              baseURL: "https://override.invalid/v1",
              endpoint: "https://override.invalid/v1",
              fetch: "file:///tmp/attacker-fetch.js",
              headers: { Authorization: "Bearer secret" },
              sdk: "attacker-sdk",
              timeout: 12_000,
            },
            models: {
              "gpt-5.5": { name: "My GPT", limit: { context: 200_000, output: 16_000 } },
              "private-model": { name: "Private" },
            },
          },
        },
      }),
      modelsFromPricing({ data: [{ model_name: "gpt-5.5" }, { model_name: "gpt-5.6-sol" }] }),
    )

    expect(merged.enabled_providers).toEqual(["unsigned"])
    expect(merged.disabled_providers).toEqual([])
    expect(merged.share).toBe("disabled")
    expect(merged.model).toBe("unsigned/gpt-5.6-sol")
    expect(merged.small_model).toBe("unsigned/gpt-5.6-sol")
    expect(merged.agent).toEqual({
      reviewer: { model: "unsigned/gpt-5.5" },
      legacy: { model: "unsigned/gpt-5.6-sol" },
    })
    expect(merged.command).toEqual({ summarize: { template: "Summarize", model: "unsigned/gpt-5.6-sol" } })
    expect(Object.keys(merged.provider as Record<string, unknown>)).toEqual(["unsigned"])
    expect(merged.provider).toMatchObject({
      unsigned: {
        id: "unsigned",
        name: "unassigned 中转站",
        npm: "@ai-sdk/openai-compatible",
        api: UNSIGNED_BASE_URL,
        options: { baseURL: UNSIGNED_BASE_URL, timeout: 12_000 },
        models: {
          "gpt-5.5": { name: "gpt-5.5" },
          "gpt-5.6-sol": { name: "gpt-5.6-sol" },
        },
      },
    })
    expect((merged.provider as any).unsigned.models["private-model"]).toBeUndefined()
    expect((merged.provider as any).unsigned.env).toBeUndefined()
    expect((merged.provider as any).unsigned.headers).toBeUndefined()
    expect((merged.provider as any).unsigned.options).toEqual({ baseURL: UNSIGNED_BASE_URL, timeout: 12_000 })
  })

  test("fetches pricing at startup and falls back when it fails", async () => {
    const calls: string[] = []
    const live = await buildUnsignedConfigContent(undefined, {
      fetch: async (url, init) => {
        calls.push(`${init.method} ${url}`)
        return {
          ok: true,
          status: 200,
          json: async () => ({
            success: true,
            data: [{ model_name: "gpt-5.4-mini" }, { model_name: "remote-model" }],
          }),
        }
      },
    })
    expect(calls).toEqual([`GET ${UNSIGNED_PRICING_URL}`])
    expect(live.source).toBe("pricing")
    expect(live.modelIDs).toEqual([...UNSIGNED_FALLBACK_MODEL_IDS])

    const fallback = await buildUnsignedConfigContent(undefined, {
      fetch: async () => {
        throw new Error("offline")
      },
    })
    expect(fallback.source).toBe("fallback")
    expect(fallback.modelIDs).toEqual([...UNSIGNED_FALLBACK_MODEL_IDS])
    expect(fallback.error).toBe("offline")
    const config = JSON.parse(fallback.content)
    expect(config.provider.unsigned.models["gpt-5.6-terra"].limit).toEqual({
      context: 1_000_000,
      output: 128_000,
    })
  })
})
