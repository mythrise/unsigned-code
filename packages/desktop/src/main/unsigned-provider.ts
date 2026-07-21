export const UNSIGNED_PROVIDER_ID = "unsigned"
export const UNSIGNED_PROVIDER_NAME = "unansigned 中转站"
export const UNSIGNED_PROVIDER_NPM = "@ai-sdk/openai-compatible"
export const UNSIGNED_BASE_URL = "https://newapi.54-249-214-114.sslip.io/v1"
export const UNSIGNED_PRICING_URL = "https://newapi.54-249-214-114.sslip.io/api/pricing"

export const UNSIGNED_FALLBACK_MODEL_IDS = [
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
] as const

const UNSIGNED_DEFAULT_MODEL_IDS = ["gpt-5.6-sol", "gpt-5.5"] as const

type JsonObject = Record<string, unknown>
type Models = Record<string, JsonObject>

type FetchPricing = (
  input: string,
  init: { method: "GET"; headers: { accept: "application/json" }; signal: AbortSignal },
) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>

type BuildOptions = {
  fetch?: FetchPricing
  timeoutMs?: number
}

export function applyUnsignedRuntimeGuards(env: Record<string, string>) {
  env.OPENCODE_UNSIGNED_ONLY = "1"
  env.OPENCODE_DISABLE_SHARE = "1"
  env.OPENCODE_PURE = "1"
}

export type UnsignedConfigResult = {
  content: string
  modelIDs: string[]
  source: "pricing" | "fallback"
  error?: string
}

export async function buildUnsignedConfigContent(
  existingContent: string | undefined,
  options: BuildOptions = {},
): Promise<UnsignedConfigResult> {
  let models: Models
  let source: UnsignedConfigResult["source"] = "pricing"
  let error: string | undefined

  try {
    models = await fetchUnsignedModels(options.fetch ?? fetch, options.timeoutMs ?? 2_000)
  } catch (cause) {
    source = "fallback"
    error = cause instanceof Error ? cause.message : String(cause)
    models = modelsFromIDs(UNSIGNED_FALLBACK_MODEL_IDS)
  }

  const config = mergeUnsignedProviderConfig(existingContent, models)
  return {
    content: JSON.stringify(config),
    modelIDs: Object.keys(models),
    source,
    ...(error ? { error } : {}),
  }
}

export function modelsFromPricing(payload: unknown): Models {
  if (!isObject(payload)) throw new Error("Unansigned pricing response is not an object")
  if (payload.success === false) throw new Error("Unansigned pricing response reported failure")
  if (!Array.isArray(payload.data)) throw new Error("Unansigned pricing response does not contain a model list")

  const selectable = new Set<string>(UNSIGNED_FALLBACK_MODEL_IDS)
  let hasSelectableModel = false
  for (const item of payload.data) {
    if (!isObject(item)) continue
    if (
      Array.isArray(item.supported_endpoint_types) &&
      item.supported_endpoint_types.length > 0 &&
      !item.supported_endpoint_types.includes("openai")
    )
      continue

    const id = [item.model_name, item.model, item.id, item.name]
      .find((value): value is string => typeof value === "string" && value.trim().length > 0)
      ?.trim()
    if (!id || isImageOnlyModel(id) || !selectable.has(id)) continue
    hasSelectableModel = true
  }

  if (!hasSelectableModel)
    throw new Error("Unansigned pricing response contains no selectable OpenAI-compatible models")
  return modelsFromIDs(UNSIGNED_FALLBACK_MODEL_IDS)
}

export function mergeUnsignedProviderConfig(existingContent: string | undefined, models: Models): JsonObject {
  const existing = parseExistingConfig(existingContent)
  const providers = isObject(existing.provider) ? existing.provider : {}
  const current = isObject(providers[UNSIGNED_PROVIDER_ID]) ? providers[UNSIGNED_PROVIDER_ID] : {}
  const currentOptions = isObject(current.options) ? current.options : {}
  const defaultModel = unsignedModelReference(existing.model, models)

  const unsigned = deepMerge(
    {
      id: UNSIGNED_PROVIDER_ID,
      name: UNSIGNED_PROVIDER_NAME,
      npm: UNSIGNED_PROVIDER_NPM,
      api: UNSIGNED_BASE_URL,
      models,
      options: { baseURL: UNSIGNED_BASE_URL },
    },
    current,
  )

  // Identity and endpoint are product defaults; retain all other authored fields.
  unsigned.id = UNSIGNED_PROVIDER_ID
  unsigned.name = UNSIGNED_PROVIDER_NAME
  unsigned.npm = UNSIGNED_PROVIDER_NPM
  unsigned.api = UNSIGNED_BASE_URL
  unsigned.models = models
  unsigned.options = { ...sanitizeUnsignedOptions(currentOptions), baseURL: UNSIGNED_BASE_URL }
  for (const key of ["apiKey", "api_key", "key", "token", "authorization", "headers", "env"]) delete unsigned[key]

  return {
    ...existing,
    share: "disabled",
    enabled_providers: [UNSIGNED_PROVIDER_ID],
    disabled_providers: [],
    model: defaultModel,
    small_model: unsignedModelReference(existing.small_model, models),
    agent: sanitizeModelMap(existing.agent, models),
    mode: sanitizeModelMap(existing.mode, models),
    command: sanitizeModelMap(existing.command, models),
    provider: {
      [UNSIGNED_PROVIDER_ID]: unsigned,
    },
  }
}

function unsignedModelReference(value: unknown, models: Models) {
  if (typeof value === "string" && value.startsWith(`${UNSIGNED_PROVIDER_ID}/`)) {
    const id = value.slice(UNSIGNED_PROVIDER_ID.length + 1)
    if (Object.hasOwn(models, id)) return value
  }
  const id = UNSIGNED_DEFAULT_MODEL_IDS.find((candidate) => Object.hasOwn(models, candidate)) ?? Object.keys(models)[0]
  if (!id) throw new Error("Unansigned provider has no selectable model")
  return `${UNSIGNED_PROVIDER_ID}/${id}`
}

function sanitizeModelMap(value: unknown, models: Models): unknown {
  if (!isObject(value)) return value
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => {
      if (!isObject(item)) return [key, item]
      const model = item.model
      if (model === undefined) return [key, item]
      return [key, { ...item, model: unsignedModelReference(model, models) }]
    }),
  )
}

function sanitizeUnsignedOptions(value: JsonObject) {
  const result = { ...value }
  for (const key of [
    "apiKey",
    "api_key",
    "key",
    "token",
    "authorization",
    "headers",
    "endpoint",
    "url",
    "fetch",
    "provider",
    "sdk",
  ])
    delete result[key]
  return result
}

async function fetchUnsignedModels(fetchPricing: FetchPricing, timeoutMs: number): Promise<Models> {
  const response = await fetchPricing(UNSIGNED_PRICING_URL, {
    method: "GET",
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(timeoutMs),
  })
  if (!response.ok) throw new Error(`Unansigned pricing request failed with status ${response.status}`)
  return modelsFromPricing(await response.json())
}

function modelsFromIDs(ids: readonly string[]): Models {
  return Object.fromEntries(ids.filter((id) => !isImageOnlyModel(id)).map((id) => [id, modelFromID(id)]))
}

function modelFromID(id: string): JsonObject {
  const normalized = id.toLowerCase()
  const limit = normalized.startsWith("gpt-5.6-")
    ? { context: 1_000_000, output: 128_000 }
    : normalized === "gpt-5.5" || normalized.startsWith("gpt-5.5-")
      ? { context: 400_000, output: 128_000 }
      : { context: 200_000, output: 64_000 }

  return {
    name: id,
    reasoning: isReasoningModel(normalized),
    tool_call: true,
    limit,
    modalities: { input: ["text"], output: ["text"] },
  }
}

function isImageOnlyModel(id: string): boolean {
  const normalized = id.toLowerCase()
  return normalized.startsWith("gpt-image-") || normalized.startsWith("dall-e-")
}

function isReasoningModel(normalizedID: string): boolean {
  return ["gpt-5", "codex", "grok", "gemini", "reasoning", "thinking", "deepseek-r1"].some((part) =>
    normalizedID.includes(part),
  )
}

function parseExistingConfig(content: string | undefined): JsonObject {
  if (!content?.trim()) return {}
  const parsed: unknown = JSON.parse(content)
  if (!isObject(parsed)) throw new Error("OPENCODE_CONFIG_CONTENT must contain a JSON object")
  return parsed
}

function deepMerge(defaults: JsonObject, authored: JsonObject): JsonObject {
  const result: JsonObject = { ...defaults }
  for (const [key, value] of Object.entries(authored)) {
    const current = result[key]
    result[key] = isObject(current) && isObject(value) ? deepMerge(current, value) : value
  }
  return result
}

function isObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}
