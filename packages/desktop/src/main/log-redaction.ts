const URL_IN_TEXT = /\b[a-z][a-z0-9+.-]*:\/\/[^\s"'<>]+/gi
const SENSITIVE_HEADER = /(\b(?:proxy-authorization|authorization|set-cookie|cookie)\s*:\s*)[^\r\n]*/gi
const SENSITIVE_QUERY_VALUE =
  /(^|[?&#\s])((?:code|token|access_token|refresh_token|id_token|signature|sig|api_key|apikey|credential|auth|state|nonce|ticket|session|session_token|jwt|key)=)[^&\s"'#]+/gi
const HIGH_RISK_ASSIGNMENT =
  /(?<![a-z0-9_.-])((?:(?:--|[a-z0-9]+[_.-]|[a-z0-9_.-]+\[))*["']?[a-z0-9]*(?:api[_-]?key|access[_-]?key(?:[_-]?id)?|secret[_-]?access[_-]?key|private[_-]?key|access[_-]?token|refresh[_-]?token|id[_-]?token|session[_-]?token|client[_-]?secret|password|secret|token|(?:proxy[_-]?)?authorization|(?:set[_-]?)?cookie|credentials?|ticket|jwt)["']?\]?\s*[:=]\s*)(?:(?:Bearer|Basic|Digest)\s+[^\r\n]+|"[^"]*"|'[^']*'|[^\s,;&#\])]+)/gim
const CONTEXT_SECRET_ASSIGNMENT =
  /(?<![a-z0-9_.-])((?:(?:--|[a-z0-9_.-]+\[))?["']?(?:auth|code|nonce|sig|signature|state|oauth[_-]?code|authorization[_-]?code)["']?\]?\s*[:=]\s*)(?:(?:Bearer|Basic|Digest)\s+[^\r\n]+|"[^"]*"|'[^']*'|[^\s,;&#\])]+)/gim
const BEARER_TOKEN = /\bBearer\s+[^\s,"']+/gi
const HIGH_RISK_KEY =
  /(?:api[_-]?key|access[_-]?key(?:[_-]?id)?|secret[_-]?access[_-]?key|private[_-]?key|access[_-]?token|refresh[_-]?token|id[_-]?token|session[_-]?token|client[_-]?secret|password|secret|token|authorization|cookie|credentials?|ticket|jwt)$/i
const CONTEXT_SECRET_STRING_KEY = /^(?:auth|code|nonce|sig|signature|state|oauth[_-]?code|authorization[_-]?code)$/i
const EXPORT_TEXT_FILE = /\.(?:json|jsonl|log|txt)$/i

export function isExportableDiagnosticName(name: string) {
  return EXPORT_TEXT_FILE.test(name)
}

export function safeUrlForLog(value: unknown) {
  if (typeof value !== "string" || value.length === 0) return "<invalid-url>"
  try {
    const url = new URL(value)
    url.username = ""
    url.password = ""
    url.search = ""
    url.hash = ""
    return url.href
  } catch {
    return "<invalid-url>"
  }
}

export function safeTextForLog(value: string) {
  return value
    .replace(URL_IN_TEXT, (url) => safeUrlForLog(url))
    .replace(SENSITIVE_HEADER, "$1<redacted>")
    .replace(BEARER_TOKEN, "Bearer <redacted>")
    .replace(SENSITIVE_QUERY_VALUE, "$1$2<redacted>")
    .replace(HIGH_RISK_ASSIGNMENT, "$1<redacted>")
    .replace(CONTEXT_SECRET_ASSIGNMENT, "$1<redacted>")
}

export function safeErrorForLog(error: unknown, url?: string) {
  const name = safeTextForLog(error instanceof Error ? error.name : "Error")
  let message = error instanceof Error ? error.message : String(error)
  if (url) message = message.split(url).join(safeUrlForLog(url))
  return { name, message: safeTextForLog(message) }
}

export function sanitizeDiagnosticText(name: string, text: string) {
  if (/\.json$/i.test(name)) {
    try {
      return JSON.stringify(sanitizeLogValue(JSON.parse(text)), null, 2)
    } catch {
      return safeTextForLog(text)
    }
  }
  if (/\.jsonl$/i.test(name)) {
    return text
      .split(/\r?\n/)
      .map((line) => {
        if (!line.trim()) return line
        try {
          return JSON.stringify(sanitizeLogValue(JSON.parse(line)))
        } catch {
          return safeTextForLog(line)
        }
      })
      .join("\n")
  }
  return safeTextForLog(text)
}

export function sanitizeLogValue(value: unknown, seen = new WeakSet<object>(), depth = 0): unknown {
  if (typeof value === "string") return safeTextForLog(value)
  if (value === null || value === undefined || typeof value !== "object") return value
  if (value instanceof URL) return safeUrlForLog(value.href)
  if (value instanceof Error) {
    return {
      name: safeTextForLog(value.name),
      message: safeTextForLog(value.message),
      ...(value.stack ? { stack: safeTextForLog(value.stack) } : {}),
    }
  }
  if (value instanceof Date) return value.toISOString()
  if (ArrayBuffer.isView(value) || value instanceof ArrayBuffer) return "<binary>"
  if (depth >= 6) return "<max-depth>"
  if (seen.has(value)) return "<circular>"
  seen.add(value)

  if (Array.isArray(value)) return value.map((item) => sanitizeLogValue(item, seen, depth + 1))

  const result: Record<string, unknown> = {}
  for (const [key, item] of Object.entries(value)) {
    result[key] =
      HIGH_RISK_KEY.test(key) || (typeof item === "string" && CONTEXT_SECRET_STRING_KEY.test(key))
        ? "<redacted>"
        : sanitizeLogValue(item, seen, depth + 1)
  }
  return result
}
