import { describe, expect, test } from "bun:test"
import {
  isExportableDiagnosticName,
  safeErrorForLog,
  safeTextForLog,
  safeUrlForLog,
  sanitizeDiagnosticText,
  sanitizeLogValue,
} from "./log-redaction"

describe("desktop log redaction", () => {
  test("removes URL credentials, query strings, and fragments", () => {
    const url = "https://user:password@example.com/oauth/callback?code=secret#access-token"
    expect(safeUrlForLog(url)).toBe("https://example.com/oauth/callback")
    expect(safeUrlForLog("not a url")).toBe("<invalid-url>")
    expect(safeTextForLog(`Failed ${url}`)).toBe("Failed https://example.com/oauth/callback")
    expect(safeTextForLog("socket failed ws://127.0.0.1:4096/pty?session=one&ticket=secret#retry")).toBe(
      "socket failed ws://127.0.0.1:4096/pty",
    )
    expect(safeTextForLog("clone failed ssh://user:password@example.com/repo?token=secret")).toBe(
      "clone failed ssh://example.com/repo",
    )
  })

  test("redacts normalized errors, standalone auth parameters, and bearer tokens", () => {
    expect(
      safeErrorForLog(
        new Error("open failed for https://example.com/oauth/callback?code=normalized-secret and code=second-secret"),
      ),
    ).toEqual({
      name: "Error",
      message: "open failed for https://example.com/oauth/callback and code=<redacted>",
    })
    expect(safeTextForLog("Authorization: Bearer abc.def.ghi")).toBe("Authorization: <redacted>")
    expect(safeTextForLog("Proxy-Authorization: Basic dXNlcjpwYXNz")).toBe("Proxy-Authorization: <redacted>")
    expect(safeTextForLog('Authorization: Digest username="bob", response="secret"')).toBe("Authorization: <redacted>")
    expect(safeTextForLog("Cookie: sid=one; csrf=two")).toBe("Cookie: <redacted>")
    expect(safeTextForLog("code: oauth-secret")).toBe("code: <redacted>")
    expect(safeTextForLog("--token=cli-secret --api-key=api-secret")).toBe("--token=<redacted> --api-key=<redacted>")
    expect(safeTextForLog("OPENAI_API_KEY=sk-secret ANTHROPIC_API_KEY=other-secret")).toBe(
      "OPENAI_API_KEY=<redacted> ANTHROPIC_API_KEY=<redacted>",
    )
    expect(safeTextForLog("[token: bracket-secret] (code: oauth-secret) headers[token]=header-secret")).toBe(
      "[token: <redacted>] (code: <redacted>) headers[token]=<redacted>",
    )
    expect(safeTextForLog("errorCode=ECONNRESET tokenCount=3 monkey=banana")).toBe(
      "errorCode=ECONNRESET tokenCount=3 monkey=banana",
    )
    expect(safeTextForLog("error.code=ECONNRESET status_code=503")).toBe("error.code=ECONNRESET status_code=503")
    expect(safeTextForLog("callback #access_token=secret&state=state-secret")).toBe(
      "callback #access_token=<redacted>&state=<redacted>",
    )
  })

  test("recursively redacts sensitive fields and URLs in structured metadata", () => {
    expect(
      sanitizeLogValue({
        url: "unsigned://auth/callback?token=secret#done",
        password: "local-password",
        nested: {
          authorization: "Bearer raw-token",
          accessKeyId: "AKIAEXAMPLE",
          privateKey: "private-material",
          openaiApiKey: "sk-secret",
          githubToken: "gh-secret",
          providerAccessToken: "provider-secret",
          message: "code=secret",
        },
      }),
    ).toEqual({
      url: "unsigned://auth/callback",
      password: "<redacted>",
      nested: {
        authorization: "<redacted>",
        accessKeyId: "<redacted>",
        privateKey: "<redacted>",
        openaiApiKey: "<redacted>",
        githubToken: "<redacted>",
        providerAccessToken: "<redacted>",
        message: "code=<redacted>",
      },
    })

    const error = new Error("request failed")
    error.name = "https://example.com/failure?token=secret"
    expect(sanitizeLogValue(error)).toMatchObject({ name: "https://example.com/failure" })
  })

  test("allows only sanitized text formats into the shareable diagnostics zip", () => {
    expect(["main.log", "manifest.json", "events.jsonl", "notes.txt"].every(isExportableDiagnosticName)).toBe(true)
    expect(["crash.dmp", "network.netlog", "archive.zip", "heap.heapsnapshot"].some(isExportableDiagnosticName)).toBe(
      false,
    )
  })

  test("parses and re-serializes JSON diagnostics without leaking nested secrets", () => {
    const sanitized = sanitizeDiagnosticText(
      "server.json",
      JSON.stringify({
        password: "secret",
        nested: { token: "nested-token", code: "oauth-code", errorCode: 500 },
        url: "https://example.com/callback?code=query-secret#fragment",
      }),
    )

    expect(JSON.parse(sanitized)).toEqual({
      password: "<redacted>",
      nested: { token: "<redacted>", code: "<redacted>", errorCode: 500 },
      url: "https://example.com/callback",
    })
  })

  test("sanitizes each JSONL record independently and falls back safely for text lines", () => {
    const sanitized = sanitizeDiagnosticText(
      "events.jsonl",
      ['{"token":"first"}', '{"message":"https://example.com/path?sig=second"}', "code=third"].join("\n"),
    )
    const lines = sanitized.split("\n")

    expect(JSON.parse(lines[0])).toEqual({ token: "<redacted>" })
    expect(JSON.parse(lines[1])).toEqual({ message: "https://example.com/path" })
    expect(lines[2]).toBe("code=<redacted>")
  })

  test("redacts secrets from malformed JSON and truncated JSONL without hiding ordinary error codes", () => {
    const malformed = [
      '{"token":"token-secret"',
      '{"code":"oauth-secret"',
      '{"state":"csrf-secret"',
      '{"nonce":"nonce-secret"',
      '{"signature":"sig-secret"',
      '{"openaiApiKey":"sk-secret"',
      '{"githubToken":"gh-secret"',
      '{"providerAccessToken":"provider-secret"',
      '{"accessKeyId":"AKIAEXAMPLE"',
      '{"privateKey":"private-material"',
      "token: plain-secret",
    ]
    for (const value of malformed) {
      expect(sanitizeDiagnosticText("broken.json", value)).not.toContain(
        value.split(/[:=]/).at(-1)?.replace(/["}]/g, ""),
      )
      expect(sanitizeDiagnosticText("broken.json", value)).toContain("<redacted>")
    }
    expect(sanitizeDiagnosticText("broken.json", '{"errorCode":"ECONNRESET","code":"oauth-secret"')).toContain(
      '"errorCode":"ECONNRESET"',
    )
  })
})
