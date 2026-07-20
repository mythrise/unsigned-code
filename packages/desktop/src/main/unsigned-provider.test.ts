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
  test("hard-disables upstream sharing in the unsigned runtime", () => {
    const env = { OPENCODE_DISABLE_SHARE: "0" }
    applyUnsignedRuntimeGuards(env)
    expect(env).toEqual({ OPENCODE_DISABLE_SHARE: "1", OPENCODE_UNSIGNED_ONLY: "1" })
  })

  test("converts OpenAI-compatible pricing entries into models", () => {
    expect(
      modelsFromPricing({
        success: true,
        data: [
          { model_name: "gpt-5.6-sol", supported_endpoint_types: ["openai"] },
          { model_name: "image-only", supported_endpoint_types: ["image-generation"] },
          { model_name: "gpt-image-2", supported_endpoint_types: ["openai"] },
          { model_name: " gpt-5.5 " },
          { model_name: "gpt-5.5" },
          { model_name: "plain-text-model" },
        ],
      }),
    ).toMatchObject({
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
      "plain-text-model": {
        reasoning: false,
        tool_call: true,
        limit: { context: 200_000, output: 64_000 },
      },
    })
    expect(() => modelsFromPricing({ data: [{ model_name: "gpt-image-2" }] })).toThrow(
      "contains no OpenAI-compatible models",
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
            options: { apiKey: "secret", baseURL: "https://override.invalid/v1", timeout: 12_000 },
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
        name: "unansigned 中转站",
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
  })

  test("fetches pricing at startup and falls back when it fails", async () => {
    const calls: string[] = []
    const live = await buildUnsignedConfigContent(undefined, {
      fetch: async (url, init) => {
        calls.push(`${init.method} ${url}`)
        return {
          ok: true,
          status: 200,
          json: async () => ({ success: true, data: [{ model_name: "remote-model" }] }),
        }
      },
    })
    expect(calls).toEqual([`GET ${UNSIGNED_PRICING_URL}`])
    expect(live.source).toBe("pricing")
    expect(live.modelIDs).toEqual(["remote-model"])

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
