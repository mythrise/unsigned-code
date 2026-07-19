import { createMemo, createResource, createSignal } from "solid-js"
import type { Platform } from "@/context/platform"

export type ProxyPortValue = { valid: true; port: number | null } | { valid: false; port: null; error: string }

export function parseProxyPortInput(value: string): ProxyPortValue {
  const input = value.trim()
  if (!input) return { valid: true, port: null }
  if (!/^\d+$/.test(input)) return { valid: false, port: null, error: "请输入 1–65535 的整数端口。" }
  const port = Number(input)
  if (!Number.isSafeInteger(port) || port < 1 || port > 65_535) {
    return { valid: false, port: null, error: "端口范围必须为 1–65535。" }
  }
  return { valid: true, port }
}

export function createProxyPortSetting(platform: Platform) {
  const [input, setInput] = createSignal("")
  const [saved, setSaved] = createSignal<number | null>()
  const [saving, setSaving] = createSignal(false)
  const [restartRequired, setRestartRequired] = createSignal(false)
  const supported = () => !!platform.getProxyPort && !!platform.setProxyPort

  const [loaded] = createResource(async () => {
    const port = supported() ? await platform.getProxyPort!() : null
    setInput(port === null ? "" : String(port))
    setSaved(port)
    return true
  })

  const parsed = createMemo(() => parseProxyPortInput(input()))
  const error = createMemo(() => {
    const value = parsed()
    return value.valid ? undefined : value.error
  })
  const dirty = createMemo(() => {
    const value = parsed()
    if (!value.valid || saved() === undefined) return false
    return value.port !== saved()
  })

  const save = async () => {
    const value = parsed()
    if (!supported()) throw new Error("当前平台不支持代理端口设置。")
    if (!value.valid) throw new Error(value.error)
    setSaving(true)
    try {
      const port = await platform.setProxyPort!(value.port)
      setSaved(port)
      setInput(port === null ? "" : String(port))
      setRestartRequired(true)
      return port
    } finally {
      setSaving(false)
    }
  }

  return {
    input,
    setInput,
    error,
    dirty,
    saving,
    restartRequired,
    supported,
    ready: () => loaded() === true,
    save,
    restart: () => platform.restart(),
  }
}
