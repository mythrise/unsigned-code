import { createMemo, createSignal, For, Show } from "solid-js"
import { usePlatform, type ApiSwitchModel, type ApiSwitchTarget } from "@/context/platform"
import { useProviders } from "@/hooks/use-providers"
import { ButtonV2 } from "@opencode-ai/ui/v2/button-v2"
import { Icon } from "@opencode-ai/ui/v2/icon"
import { showToast } from "@/utils/toast"

const inputClass =
  "h-10 w-full rounded-[7px] border border-v2-border-border-base bg-v2-background-bg-layer-01 px-3 text-[13px] text-v2-text-text-base outline-none focus:border-v2-border-border-focus focus:ring-1 focus:ring-v2-border-border-focus"

function targetLabel(target: ApiSwitchTarget) {
  return target === "codex" ? "Codex" : "Claude Code"
}

export default function ApiSwitchView() {
  const platform = usePlatform()
  const providers = useProviders()
  const [target, setTarget] = createSignal<ApiSwitchTarget>("codex")
  const [baseURL, setBaseURL] = createSignal("https://newapi.54-249-214-114.sslip.io/v1")
  const [apiKey, setApiKey] = createSignal("")
  const [busy, setBusy] = createSignal<"preview" | "apply" | "restore">()
  const [preview, setPreview] = createSignal<{ content: string; changed: boolean; path: string }>()
  const models = createMemo<ApiSwitchModel[]>(() => {
    const provider = providers.all().get("unsigned")
    if (!provider) return []
    return Object.entries(provider.models).map(([id, model]) => ({
      id,
      name: typeof model.name === "string" ? model.name : id,
    }))
  })

  const input = () => ({ baseURL: baseURL(), apiKey: apiKey(), models: models() })

  const runPreview = async () => {
    if (!platform.apiSwitch) {
      showToast({ variant: "error", title: "当前环境不支持本地 API 配置" })
      return
    }
    if (!apiKey().trim()) {
      showToast({ variant: "error", title: "请输入中转站 API Key" })
      return
    }
    if (models().length === 0) {
      showToast({ variant: "error", title: "尚未同步到可用模型" })
      return
    }
    try {
      setBusy("preview")
      const result = await platform.apiSwitch.preview(target(), input())
      setPreview(result)
    } catch (error) {
      showToast({ variant: "error", title: "配置预览失败", description: error instanceof Error ? error.message : String(error) })
    } finally {
      setBusy(undefined)
    }
  }

  const apply = async () => {
    if (!platform.apiSwitch || !preview()) return
    try {
      setBusy("apply")
      const result = await platform.apiSwitch.apply(target(), input())
      setPreview(result)
      showToast({ variant: "success", title: `${targetLabel(target())} 配置已应用` })
      setApiKey("")
    } catch (error) {
      showToast({ variant: "error", title: "配置应用失败", description: error instanceof Error ? error.message : String(error) })
    } finally {
      setBusy(undefined)
    }
  }

  const restore = async () => {
    if (!platform.apiSwitch) return
    try {
      setBusy("restore")
      await platform.apiSwitch.restore(target())
      setPreview(undefined)
      showToast({ variant: "success", title: `${targetLabel(target())} 已恢复备份` })
    } catch (error) {
      showToast({ variant: "error", title: "没有可恢复的备份", description: error instanceof Error ? error.message : String(error) })
    } finally {
      setBusy(undefined)
    }
  }

  return (
    <section class="flex max-w-[900px] flex-col gap-7">
      <div>
        <div class="mb-2 font-mono text-[12px] uppercase tracking-[0.16em] text-v2-text-text-faint">CLI ROUTING</div>
        <h2 class="text-[28px] leading-9 text-v2-text-text-strong">API 配置切换</h2>
        <p class="mt-3 max-w-[720px] text-[13px] leading-5 text-v2-text-text-muted">
          将当前已同步的 unassigned 模型目录写入本机 Codex 或 Claude Code 配置。配置文件先备份，官方 OAuth 和未由本应用管理的字段会保留。
        </p>
      </div>
      <Show when={platform.apiSwitch} fallback={<div class="border-y border-v2-border-border-base py-5 text-[13px] text-v2-text-text-muted">此功能仅在桌面应用中可用。</div>}>
        <div class="grid gap-5 border-y border-v2-border-border-base py-6">
          <label class="flex flex-col gap-2 text-[12px] text-v2-text-text-muted">
            客户端
            <select class={inputClass} value={target()} onChange={(event) => { setTarget(event.currentTarget.value as ApiSwitchTarget); setPreview(undefined) }}>
              <option value="codex">Codex</option>
              <option value="claude">Claude Code</option>
            </select>
          </label>
          <label class="flex flex-col gap-2 text-[12px] text-v2-text-text-muted">
            中转站请求地址
            <input class={inputClass} value={baseURL()} onInput={(event) => setBaseURL(event.currentTarget.value)} spellcheck={false} readOnly />
          </label>
          <label class="flex flex-col gap-2 text-[12px] text-v2-text-text-muted">
            API Key
            <input class={inputClass} type="password" value={apiKey()} onInput={(event) => setApiKey(event.currentTarget.value)} autocomplete="off" />
          </label>
          <div class="flex items-center justify-between gap-4 text-[12px] text-v2-text-text-muted">
            <span>{models().length} 个模型将写入配置目录</span>
            <ButtonV2 variant="contrast" size="normal" onClick={() => void runPreview()} disabled={busy() !== undefined}>
              <Icon name="eye" class="mr-1.5" />{busy() === "preview" ? "生成中…" : "预览变更"}
            </ButtonV2>
          </div>
        </div>
        <Show when={preview()}>
          {(item) => <div class="grid gap-4 border-b border-v2-border-border-base pb-6">
            <div class="flex items-center justify-between gap-3">
              <div class="min-w-0 text-[12px] text-v2-text-text-muted"><span class="text-v2-text-text-strong">{item().changed ? "将修改" : "无需修改"}</span><span class="ml-2 break-all">{item().path}</span></div>
              <ButtonV2 variant="contrast" size="normal" onClick={() => void apply()} disabled={busy() !== undefined || !item().changed}>应用</ButtonV2>
            </div>
            <pre class="max-h-[360px] overflow-auto rounded-[7px] border border-v2-border-border-base bg-v2-background-bg-layer-01 p-4 text-[11px] leading-5 text-v2-text-text-muted">{item().content}</pre>
          </div>}
        </Show>
        <div class="flex items-center justify-between gap-4">
          <span class="text-[12px] text-v2-text-text-faint">恢复会把最近一次备份放回原配置路径。</span>
          <ButtonV2 variant="ghost-muted" size="normal" onClick={() => void restore()} disabled={busy() !== undefined}><Icon name="rotate-ccw" class="mr-1.5" />恢复备份</ButtonV2>
        </div>
      </Show>
    </section>
  )
}
