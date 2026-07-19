import { authTokenFromCredentials } from "@/utils/server"
import { SKIN_MAX_DATA_URL_BYTES, dataUrlParts } from "./skin-image"

type ServerContext = {
  url: string
  server: {
    http: {
      url: string
      username?: string
      password?: string
    }
  }
}

export type GenerateUnsignedSkinInput = {
  prompt: string
  referenceImage?: string
}

export type GenerateUnsignedSkinResult = {
  dataUrl: string
  model: string
  mediaType: string
}

export type SkinFetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>

export type GenerateUnsignedSkinOptions = {
  signal?: AbortSignal
  fetch?: SkinFetch
}

export async function generateUnsignedSkinImage(
  server: ServerContext,
  input: GenerateUnsignedSkinInput,
  options: GenerateUnsignedSkinOptions = {},
): Promise<GenerateUnsignedSkinResult> {
  const prompt = input.prompt.trim()
  if (prompt.length < 4) throw new Error("请至少输入 4 个字符的皮肤描述。")
  if (prompt.length > 4_000) throw new Error("皮肤描述不能超过 4000 个字符。")

  const reference = input.referenceImage ? dataUrlParts(input.referenceImage) : undefined
  if (input.referenceImage && !reference) throw new Error("参考图片格式无效。")

  const headers: Record<string, string> = { "content-type": "application/json", accept: "application/json" }
  const credentials = server.server.http
  if (credentials.password) {
    headers.Authorization = `Basic ${authTokenFromCredentials({
      username: credentials.username,
      password: credentials.password,
    })}`
  }

  const response = await (options.fetch ?? globalThis.fetch)(
    `${server.url.replace(/\/+$/, "")}/experimental/unsigned/skin`,
    {
      method: "POST",
      headers,
      signal: options.signal,
      body: JSON.stringify({
        prompt,
        ...(reference ? { referenceImage: { mediaType: reference.mediaType, base64: reference.base64 } } : {}),
      }),
    },
  )

  const payload: unknown = await response.json().catch(() => undefined)
  if (!response.ok) {
    const message =
      payload && typeof payload === "object" && "message" in payload && typeof payload.message === "string"
        ? payload.message
        : `皮肤生成失败（${response.status}）。`
    throw new Error(message)
  }
  if (!payload || typeof payload !== "object") throw new Error("皮肤生成返回为空。")
  const dataUrl = Reflect.get(payload, "dataUrl")
  const model = Reflect.get(payload, "model")
  const generated = typeof dataUrl === "string" ? dataUrlParts(dataUrl) : undefined
  if (!generated || dataUrl.length > SKIN_MAX_DATA_URL_BYTES) {
    throw new Error("皮肤生成返回的图片无效。")
  }
  return {
    dataUrl,
    model: typeof model === "string" ? model : "gpt-image-2",
    mediaType: generated.mediaType,
  }
}
