import { ButtonV2 } from "@opencode-ai/ui/v2/button-v2"
import { Icon } from "@opencode-ai/ui/v2/icon"
import { For, Show, createMemo, createSignal } from "solid-js"
import { usePlatform } from "@/context/platform"
import { useServerSDK } from "@/context/server-sdk"
import { skinBackgroundStyle, useSkin } from "@/context/skin"
import { generateUnsignedSkinImage } from "@/context/skin-api"
import { normalizeSkinImage } from "@/context/skin-image"
import { showToast } from "@/utils/toast"

const textareaClass =
  "min-h-28 w-full resize-y rounded-[8px] border border-v2-border-border-base bg-v2-background-bg-layer-01 px-3 py-2.5 text-[13px] leading-5 text-v2-text-text-base outline-none transition-colors placeholder:text-v2-text-text-faint focus:border-v2-border-border-focus focus:ring-1 focus:ring-v2-border-border-focus"

function skinID(prefix: string) {
  const id = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`
  return `${prefix}-${id}`
}

export default function UnsignedSkinsView() {
  const skin = useSkin()
  const platform = usePlatform()
  const serverSDK = useServerSDK()
  let fileInput: HTMLInputElement | undefined
  const [reference, setReference] = createSignal<string>()
  const [referenceName, setReferenceName] = createSignal("")
  const [prompt, setPrompt] = createSignal(
    "为开发者桌面生成一张纯背景 16:9 皮肤：左侧保持低信息密度和深色安全区，主体视觉放在右侧；银黑、克制、无文字、无 UI、无 logo、无水印。",
  )
  const [busy, setBusy] = createSignal<"upload" | "generate" | undefined>()
  const custom = createMemo(() => skin.custom())

  const setReferenceFile = async (file: File) => {
    try {
      setBusy("upload")
      const dataUrl = await normalizeSkinImage(file)
      setReference(dataUrl)
      setReferenceName(file.name)
      showToast({ variant: "success", title: "参考图片已准备好" })
    } catch (error) {
      showToast({
        variant: "error",
        title: "无法读取皮肤图片",
        description: error instanceof Error ? error.message : String(error),
      })
    } finally {
      setBusy(undefined)
    }
  }

  const chooseReference = async () => {
    if (platform.openAttachmentPickerDialog) {
      await platform.openAttachmentPickerDialog(
        { title: "选择皮肤参考图", extensions: ["png", "jpg", "jpeg", "webp"] },
        (file) => setReferenceFile(file),
      )
      return
    }
    fileInput?.click()
  }

  const useReferenceAsSkin = () => {
    const image = reference()
    if (!image) return
    const added = skin.addCustom({
      id: skinID("upload"),
      name: referenceName() || "我的图片皮肤",
      source: "upload",
      background: image,
      createdAt: Date.now(),
    })
    if (!added) {
      showToast({ variant: "error", title: "图片皮肤未保存", description: "处理后的图片不符合皮肤格式限制。" })
      return
    }
    showToast({ variant: "success", title: "图片皮肤已启用" })
  }

  const generate = async () => {
    try {
      setBusy("generate")
      const result = await generateUnsignedSkinImage(
        serverSDK(),
        {
          prompt: prompt(),
          referenceImage: reference(),
        },
        { fetch: platform.fetch },
      )
      const added = skin.addCustom({
        id: skinID("generated"),
        name: "GPT Image 皮肤",
        source: "generated",
        background: result.dataUrl,
        prompt: prompt(),
        createdAt: Date.now(),
      })
      if (!added) throw new Error("生成的图片不符合皮肤格式限制，请缩短图片或重新生成。")
      showToast({ variant: "success", title: "皮肤已生成并启用", description: result.model })
    } catch (error) {
      showToast({
        variant: "error",
        title: "皮肤生成失败",
        description: error instanceof Error ? error.message : String(error),
      })
    } finally {
      setBusy(undefined)
    }
  }

  return (
    <section class="flex flex-col gap-8">
      <div class="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
        <div class="max-w-[760px]">
          <div class="mb-2 font-mono text-[12px] uppercase tracking-[0.18em] text-v2-text-text-muted">SKIN STUDIO</div>
          <h2 class="text-[30px] leading-9 tracking-[-0.04em] text-v2-text-text-strong">让工作台换一张脸</h2>
          <p class="mt-3 text-[13px] leading-5 text-v2-text-text-muted">
            预置银黑氛围、导入自己的纯背景，或用已连接的 unassigned <code>gpt-image-2</code>{" "}
            生成皮肤。代码面板会保留高对比 scrim。
          </p>
        </div>
        <ButtonV2 variant="ghost-muted" size="normal" onClick={() => skin.reset()}>
          恢复银黑基准
        </ButtonV2>
      </div>

      <div>
        <div class="mb-3 flex items-center justify-between">
          <div>
            <h3 class="text-[18px] text-v2-text-text-strong">内置皮肤</h3>
            <p class="mt-1 text-[12px] text-v2-text-text-muted">纯背景预设，不包含第三方人物、品牌或界面截图。</p>
          </div>
          <span class="font-mono text-[12px] text-v2-text-text-faint">{skin.presets.length} PRESETS</span>
        </div>
        <div class="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <For each={skin.presets}>
            {(item) => (
              <button
                type="button"
                class="group relative min-h-36 overflow-hidden rounded-[10px] border text-left transition-[border-color,transform] duration-150 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-v2-border-border-focus"
                classList={{
                  "border-v2-border-border-focus": skin.activeId() === item.id,
                  "border-v2-border-border-base": skin.activeId() !== item.id,
                }}
                aria-pressed={skin.activeId() === item.id}
                onClick={() => skin.setActive(item.id)}
              >
                <span class="absolute inset-0" style={{ "background-image": item.background }} />
                <span class="absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-transparent" />
                <span class="relative flex h-full min-h-36 flex-col justify-end p-3">
                  <span class="text-[14px] text-white">{item.name}</span>
                  <span class="mt-1 text-[11px] text-white/65">
                    {skin.activeId() === item.id ? "当前使用" : "点击启用"}
                  </span>
                </span>
              </button>
            )}
          </For>
        </div>
      </div>

      <div class="grid gap-6 border-y border-v2-border-border-base py-6 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
        <div>
          <div class="mb-2 font-mono text-[12px] uppercase tracking-[0.14em] text-v2-text-text-faint">YOUR ART</div>
          <h3 class="text-[20px] text-v2-text-text-strong">上传或重绘一张背景</h3>
          <p class="mt-2 text-[12px] leading-5 text-v2-text-text-muted">
            建议使用 16:9、无文字和无 UI
            的纯背景。图片会在本地重新编码后保存；只有生成时选择参考图，处理后的副本才会发送到中转站。
          </p>
          <div class="mt-5 flex flex-wrap gap-2">
            <ButtonV2
              variant="contrast"
              size="normal"
              onClick={() => void chooseReference()}
              disabled={busy() !== undefined}
            >
              <Icon name="cloud-upload" class="mr-1.5" />
              {busy() === "upload" ? "处理中…" : "选择图片"}
            </ButtonV2>
            <Show when={reference()}>
              <ButtonV2
                variant="ghost-muted"
                size="normal"
                onClick={useReferenceAsSkin}
                disabled={busy() !== undefined}
              >
                仅在本机使用
              </ButtonV2>
            </Show>
          </div>
          <input
            ref={fileInput}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            class="hidden"
            onChange={(event) => {
              const file = event.currentTarget.files?.[0]
              if (file) void setReferenceFile(file)
              event.currentTarget.value = ""
            }}
          />
        </div>

        <div class="min-w-0">
          <label class="flex flex-col gap-2 text-[12px] text-v2-text-text-muted">
            <span>生图提示词</span>
            <textarea
              value={prompt()}
              maxLength={4_000}
              onInput={(event) => setPrompt(event.currentTarget.value)}
              class={textareaClass}
            />
          </label>
          <div class="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <span class="flex min-w-0 items-center gap-2 text-[12px] text-v2-text-text-faint">
              <span class="truncate">
                {reference() ? `参考图：${referenceName() || "已选择"}` : "未选择参考图，将从文字描述生成"}
              </span>
              <Show when={reference()}>
                <button
                  type="button"
                  class="shrink-0 text-v2-text-text-muted underline underline-offset-2 hover:text-v2-text-text-base"
                  onClick={() => {
                    setReference(undefined)
                    setReferenceName("")
                  }}
                  disabled={busy() !== undefined}
                >
                  清除
                </button>
              </Show>
            </span>
            <ButtonV2 variant="contrast" size="normal" onClick={() => void generate()} disabled={busy() !== undefined}>
              <Icon name="models" class="mr-1.5" />
              {busy() === "generate" ? "生成中…" : "用 gpt-image-2 生成"}
            </ButtonV2>
          </div>
        </div>
      </div>

      <Show when={custom().length > 0}>
        <div>
          <div class="mb-3 flex items-center justify-between">
            <div>
              <h3 class="text-[18px] text-v2-text-text-strong">已保存皮肤</h3>
              <p class="mt-1 text-[12px] text-v2-text-text-muted">自定义图片只保存在本机 unassigned 桌面数据中。</p>
            </div>
            <span class="font-mono text-[12px] text-v2-text-text-faint">{custom().length}</span>
          </div>
          <div class="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <For each={custom()}>
              {(item) => (
                <div
                  class="overflow-hidden rounded-[10px] border bg-v2-background-bg-layer-01"
                  classList={{
                    "border-v2-border-border-focus": skin.activeId() === item.id,
                    "border-v2-border-border-base": skin.activeId() !== item.id,
                  }}
                >
                  <button
                    type="button"
                    class="block h-28 w-full"
                    aria-label={`启用皮肤：${item.name}`}
                    aria-pressed={skin.activeId() === item.id}
                    onClick={() => skin.setActive(item.id)}
                  >
                    <span
                      class="block size-full bg-cover bg-center"
                      style={{ "background-image": skinBackgroundStyle(item) }}
                    />
                  </button>
                  <div class="flex items-center justify-between gap-2 px-3 py-2.5">
                    <button
                      type="button"
                      class="min-w-0 truncate text-left text-[13px] text-v2-text-text-strong"
                      onClick={() => skin.setActive(item.id)}
                    >
                      {item.name}
                    </button>
                    <ButtonV2 variant="ghost-muted" size="small" onClick={() => skin.removeCustom(item.id)}>
                      删除
                    </ButtonV2>
                  </div>
                </div>
              )}
            </For>
          </div>
        </div>
      </Show>
    </section>
  )
}
