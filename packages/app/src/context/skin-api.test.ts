import { describe, expect, mock, test } from "bun:test"
import { generateUnsignedSkinImage } from "./skin-api"

const server = {
  url: "http://127.0.0.1:4096/",
  server: { http: { url: "http://127.0.0.1:4096", username: "alice", password: "secret" } },
}

describe("generateUnsignedSkinImage", () => {
  test("uses the platform fetcher and forwards Basic auth/reference data", async () => {
    const fetcher = mock(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url
      expect(url).toBe("http://127.0.0.1:4096/experimental/unsigned/skin")
      expect(init?.headers).toEqual({
        "content-type": "application/json",
        accept: "application/json",
        Authorization: `Basic ${btoa("alice:secret")}`,
      })
      expect(typeof init?.body).toBe("string")
      const body = typeof init?.body === "string" ? JSON.parse(init.body) : undefined
      expect(body).toEqual({
        prompt: "draw a dark workspace",
        referenceImage: { mediaType: "image/png", base64: "YWJj" },
      })
      return new Response(
        JSON.stringify({ dataUrl: "data:image/png;base64,YWJj", model: "gpt-image-2", mediaType: "image/png" }),
        { status: 200, headers: { "content-type": "application/json" } },
      )
    })

    const result = await generateUnsignedSkinImage(
      server,
      { prompt: "  draw a dark workspace  ", referenceImage: "data:image/png;base64,YWJj" },
      { fetch: fetcher },
    )

    expect(result).toEqual({ dataUrl: "data:image/png;base64,YWJj", model: "gpt-image-2", mediaType: "image/png" })
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  test("rejects an invalid generated image before returning it to the skin store", async () => {
    const fetcher = mock(
      async () => new Response(JSON.stringify({ dataUrl: "data:text/plain;base64,YWJj" }), { status: 200 }),
    )
    await expect(generateUnsignedSkinImage(server, { prompt: "make a skin" }, { fetch: fetcher })).rejects.toThrow(
      "图片无效",
    )
  })

  test("validates prompt length before making a request", async () => {
    const fetcher = mock(async () => new Response("{}", { status: 200 }))
    await expect(generateUnsignedSkinImage(server, { prompt: "x" }, { fetch: fetcher })).rejects.toThrow("至少输入")
    expect(fetcher).not.toHaveBeenCalled()
  })
})
