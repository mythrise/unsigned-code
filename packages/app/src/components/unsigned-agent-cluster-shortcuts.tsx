import type { PromptInputControls } from "@/components/prompt-input/contracts"
import { usePlatform } from "@/context/platform"
import { useServerSync } from "@/context/server-sync"
import { useProviders } from "@/hooks/use-providers"
import {
  cloneUnsignedClusterDraft,
  createUnsignedBlankClusterDraft,
  createUnsignedClusterMember,
  createUnsignedTemplateClusterDraft,
  mergeUnsignedClusterAgents,
  normalizeUnsignedClusterDraft,
  parseUnsignedClusters,
  removeUnsignedClusterMember,
  UNSIGNED_FALLBACK_AGENT_MODEL,
  UNSIGNED_QUICK_CLUSTER_TEMPLATES,
  unsignedManagerDisplayName,
  unsignedQuickClusterID,
  validateUnsignedClusterDraft,
  type UnsignedClusterDraft,
  type UnsignedClusterMode,
} from "@/pages/unsigned-agent-cluster"
import { showToast } from "@/utils/toast"
import { useDialog } from "@opencode-ai/ui/context/dialog"
import { ButtonV2 } from "@opencode-ai/ui/v2/button-v2"
import { Dialog, DialogBody, DialogFooter, DialogHeader, DialogTitleGroup } from "@opencode-ai/ui/v2/dialog-v2"
import { Icon } from "@opencode-ai/ui/v2/icon"
import { createMemo, createSignal, For, Show } from "solid-js"
import { createStore } from "solid-js/store"

type Props = {
  agents: PromptInputControls["agents"]
  restoreFocus?: () => void
}

type ModelOption = { value: string; label: string }

const modes: Array<{ id: UnsignedClusterMode; label: string }> = [
  { id: "sequential", label: "顺序" },
  { id: "parallel", label: "并行" },
  { id: "dispatch", label: "调度" },
]

export function UnsignedAgentClusterShortcuts(props: Props) {
  const platform = usePlatform()
  return (
    <Show when={platform.platform === "desktop" && !!platform.openUnsignedPage}>
      <UnsignedAgentClusterShortcutsInner {...props} />
    </Show>
  )
}

function UnsignedAgentClusterShortcutsInner(props: Props) {
  const dialog = useDialog()
  const providers = useProviders()
  const serverSync = useServerSync()
  const [busy, setBusy] = createSignal<string>()
  const provider = createMemo(() => providers.all().get("unsigned"))
  const modelOptions = createMemo<ModelOption[]>(() => {
    const result = Object.values(provider()?.models ?? {})
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((model) => ({ value: `unsigned/${model.id}`, label: model.name }))
    if (result.length === 0) result.push({ value: UNSIGNED_FALLBACK_AGENT_MODEL, label: "gpt-5.6-sol" })
    return result
  })
  const saved = createMemo(() => parseUnsignedClusters(serverSync().data.config.agent ?? {}))

  const saveAndSelect = async (draft: UnsignedClusterDraft, source: string) => {
    const error = validateUnsignedClusterDraft(draft)
    if (error) throw new Error(error)
    const normalized = normalizeUnsignedClusterDraft({
      ...draft,
      manager: { ...draft.manager, enabled: true },
    })
    const nextAgents = mergeUnsignedClusterAgents(serverSync().data.config.agent ?? {}, normalized)
    setBusy(source)
    try {
      await serverSync().updateConfig({ agent: nextAgents })
      serverSync().set("config", "agent", nextAgents)
      await serverSync().refreshAgents()
      props.agents.select(unsignedManagerDisplayName(normalized))
      props.restoreFocus?.()
      showToast({ variant: "success", title: `已选用 Agent 小队「${normalized.name}」` })
    } finally {
      setBusy(undefined)
    }
  }

  const useQuickCluster = async (template: (typeof UNSIGNED_QUICK_CLUSTER_TEMPLATES)[number]) => {
    if (busy()) return
    const id = unsignedQuickClusterID(template.id)
    const existing = saved().find((cluster) => cluster.draft.id === id && cluster.draft.manager.enabled)
    if (existing) {
      props.agents.select(unsignedManagerDisplayName(existing.draft))
      props.restoreFocus?.()
      return
    }

    const draft = createUnsignedTemplateClusterDraft(
      template,
      modelOptions().map((model) => model.value),
      { id },
    )
    try {
      await saveAndSelect(draft, template.id)
    } catch (error) {
      showToast({
        variant: "error",
        title: `无法启用「${template.name}」`,
        description: error instanceof Error ? error.message : String(error),
      })
    }
  }

  const openCustom = () => {
    const draft = createUnsignedBlankClusterDraft(modelOptions()[0]?.value)
    void dialog.show(() => (
      <DialogUnsignedAgentCluster
        initial={draft}
        models={modelOptions()}
        onSave={(next) => saveAndSelect(next, "custom")}
      />
    ))
  }

  const selected = (template: (typeof UNSIGNED_QUICK_CLUSTER_TEMPLATES)[number]) => {
    const cluster = saved().find((item) => item.draft.id === unsignedQuickClusterID(template.id))
    return !!cluster && props.agents.current === unsignedManagerDisplayName(cluster.draft)
  }

  return (
    <div
      data-component="unsigned-agent-cluster-shortcuts"
      class="flex min-w-0 flex-wrap items-center gap-1.5 px-1"
      aria-label="Agent 集群快捷项"
    >
      <span class="mr-0.5 select-none text-[11px] text-v2-text-text-faint">Agent 小队</span>
      <For each={UNSIGNED_QUICK_CLUSTER_TEMPLATES}>
        {(template) => (
          <button
            type="button"
            aria-pressed={selected(template)}
            title={`${template.name}：${template.description}`}
            disabled={!!busy()}
            class="inline-flex h-7 items-center gap-1.5 rounded-[6px] border px-2.5 text-[12px] transition-[background-color,border-color,color] motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-v2-border-border-focus disabled:cursor-wait disabled:opacity-60"
            classList={{
              "border-v2-border-border-focus bg-v2-background-bg-layer-03 text-v2-text-text-strong": selected(template),
              "border-v2-border-border-base bg-transparent text-v2-text-text-muted hover:bg-v2-background-bg-layer-01 hover:text-v2-text-text-base":
                !selected(template),
            }}
            onClick={() => void useQuickCluster(template)}
          >
            <span
              class="size-1.5 rounded-full"
              classList={{
                "bg-v2-icon-icon-base": selected(template),
                "bg-v2-icon-icon-faint": !selected(template),
              }}
            />
            <span>{busy() === template.id ? "配置中…" : template.name}</span>
          </button>
        )}
      </For>
      <button
        type="button"
        disabled={!!busy()}
        class="inline-flex h-7 items-center gap-1 rounded-[6px] border border-dashed border-v2-border-border-base px-2.5 text-[12px] text-v2-text-text-muted transition-[background-color,border-color,color] motion-reduce:transition-none hover:border-v2-border-border-focus hover:bg-v2-background-bg-layer-01 hover:text-v2-text-text-base focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-v2-border-border-focus"
        onClick={openCustom}
      >
        <Icon name="plus" size="small" />
        自定义小队
      </button>
    </div>
  )
}

function DialogUnsignedAgentCluster(props: {
  initial: UnsignedClusterDraft
  models: ModelOption[]
  onSave: (draft: UnsignedClusterDraft) => Promise<void>
}) {
  const dialog = useDialog()
  const [state, setState] = createStore({
    draft: cloneUnsignedClusterDraft(props.initial),
    saving: false,
    feedback: "",
  })
  let memberSection: HTMLElement | undefined

  const markDirty = () => setState("feedback", "")
  const addMember = () => {
    setState("draft", "members", (members) => [
      ...members,
      createUnsignedClusterMember(
        members,
        props.models.map((model) => model.value),
      ),
    ])
    markDirty()
    queueMicrotask(() => memberSection?.scrollIntoView({ behavior: "smooth", block: "start" }))
  }

  const submit = async (event: SubmitEvent) => {
    event.preventDefault()
    if (state.saving) return
    const error = validateUnsignedClusterDraft(state.draft)
    if (error) {
      setState("feedback", error)
      return
    }
    setState("saving", true)
    setState("feedback", "正在保存并刷新 Agent…")
    try {
      await props.onSave(state.draft)
      dialog.close()
    } catch (error) {
      const description = error instanceof Error ? error.message : String(error)
      setState("feedback", description)
      showToast({ variant: "error", title: "无法保存 Agent 小队", description })
    } finally {
      setState("saving", false)
    }
  }

  return (
    <Dialog size="x-large" class="max-h-[min(760px,calc(100vh-48px))]">
      <form class="contents" onSubmit={(event) => void submit(event)}>
        <DialogHeader closeLabel="关闭">
          <DialogTitleGroup
            title="自定义 Agent 小队"
            description="配置协调 Agent、成员职责与各自模型，保存后立即作为当前会话 Agent 使用。"
          />
        </DialogHeader>
        <DialogBody class="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-4 py-4 sm:px-5">
          <div class="grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto]">
            <Field label="小队名称">
              <input
                autofocus
                value={state.draft.name}
                class={inputClass}
                onInput={(event) => {
                  setState("draft", "name", event.currentTarget.value)
                  markDirty()
                }}
              />
            </Field>
            <div>
              <div class="mb-2 text-[12px] text-v2-text-text-muted">执行模式</div>
              <div class="flex h-10 overflow-hidden rounded-[7px] border border-v2-border-border-base" role="group">
                <For each={modes}>
                  {(mode) => (
                    <button
                      type="button"
                      aria-pressed={state.draft.mode === mode.id}
                      class="border-r border-v2-border-border-base px-3 text-[12px] text-v2-text-text-muted last:border-r-0 hover:bg-v2-background-bg-layer-01"
                      classList={{
                        "bg-v2-background-bg-layer-03 text-v2-text-text-strong": state.draft.mode === mode.id,
                      }}
                      onClick={() => {
                        setState("draft", "mode", mode.id)
                        markDirty()
                      }}
                    >
                      {mode.label}
                    </button>
                  )}
                </For>
              </div>
            </div>
          </div>

          <section class="border-y border-v2-border-border-base py-5">
            <div class="mb-4">
              <h3 class="text-[14px] text-v2-text-text-strong">协调 Agent</h3>
              <p class="mt-1 text-[12px] text-v2-text-text-muted">负责按执行模式调用成员并汇总最终结果。</p>
            </div>
            <div class="grid gap-4 sm:grid-cols-2">
              <ModelField
                label="协调模型"
                value={state.draft.manager.model}
                models={props.models}
                onChange={(value) => {
                  setState("draft", "manager", "model", value)
                  markDirty()
                }}
              />
              <Field label="补充协调规则">
                <textarea
                  value={state.draft.manager.prompt}
                  class={textareaClass}
                  placeholder="例如：冲突结论先要求成员复核。"
                  onInput={(event) => {
                    setState("draft", "manager", "prompt", event.currentTarget.value)
                    markDirty()
                  }}
                />
              </Field>
            </div>
          </section>

          <section ref={(element) => (memberSection = element)}>
            <div class="mb-3 flex items-end justify-between gap-3">
              <div>
                <h3 class="text-[14px] text-v2-text-text-strong">成员</h3>
                <p class="mt-1 text-[12px] text-v2-text-text-muted">每位成员拥有独立职责、模型与系统提示词。</p>
              </div>
              <ButtonV2 type="button" variant="ghost-muted" size="normal" icon="plus" onClick={addMember}>
                添加成员
              </ButtonV2>
            </div>
            <Show
              when={state.draft.members.length > 0}
              fallback={
                <div class="border-y border-v2-border-border-base py-8 text-center text-[12px] text-v2-text-text-muted">
                  当前没有成员。点击“添加成员”继续，保存前至少需要一名成员。
                </div>
              }
            >
              <div class="border-t border-v2-border-border-base">
                <For each={state.draft.members}>
                  {(member, index) => (
                    <fieldset class="border-b border-v2-border-border-base py-4">
                      <legend class="sr-only">成员 {index() + 1}</legend>
                      <div class="mb-3 flex items-center justify-between gap-3">
                        <span class="font-mono text-[11px] text-v2-text-text-faint">
                          MEMBER {String(index() + 1).padStart(2, "0")}
                        </span>
                        <ButtonV2
                          type="button"
                          variant="ghost-muted"
                          size="small"
                          icon="trash"
                          aria-label={`删除成员 ${member.name || index() + 1}`}
                          onClick={() => {
                            setState("draft", "members", (members) => removeUnsignedClusterMember(members, member.id))
                            markDirty()
                          }}
                        />
                      </div>
                      <div class="grid gap-3 sm:grid-cols-2">
                        <Field label="成员名称">
                          <input
                            value={member.name}
                            class={inputClass}
                            onInput={(event) => {
                              setState("draft", "members", index(), "name", event.currentTarget.value)
                              markDirty()
                            }}
                          />
                        </Field>
                        <Field label="角色与职责">
                          <input
                            value={member.role}
                            class={inputClass}
                            onInput={(event) => {
                              setState("draft", "members", index(), "role", event.currentTarget.value)
                              markDirty()
                            }}
                          />
                        </Field>
                        <ModelField
                          label="成员模型"
                          value={member.model}
                          models={props.models}
                          onChange={(value) => {
                            setState("draft", "members", index(), "model", value)
                            markDirty()
                          }}
                        />
                        <Field label="系统提示词">
                          <textarea
                            value={member.prompt}
                            class={textareaClass}
                            onInput={(event) => {
                              setState("draft", "members", index(), "prompt", event.currentTarget.value)
                              markDirty()
                            }}
                          />
                        </Field>
                      </div>
                    </fieldset>
                  )}
                </For>
              </div>
            </Show>
          </section>
          <Show when={state.feedback}>
            <p class="text-[12px] leading-5 text-v2-text-text-muted" role="status" aria-live="polite">
              {state.feedback}
            </p>
          </Show>
        </DialogBody>
        <DialogFooter>
          <ButtonV2
            class="mr-auto"
            type="button"
            variant="ghost-muted"
            icon="plus"
            disabled={state.saving}
            onClick={addMember}
          >
            添加成员 · {state.draft.members.length} 名
          </ButtonV2>
          <ButtonV2 type="button" variant="neutral" disabled={state.saving} onClick={() => dialog.close()}>
            取消
          </ButtonV2>
          <ButtonV2 type="submit" variant="contrast" disabled={state.saving}>
            {state.saving ? "保存中…" : "保存并选用"}
          </ButtonV2>
        </DialogFooter>
      </form>
    </Dialog>
  )
}

function Field(props: { label: string; children: unknown }) {
  return (
    <label class="flex min-w-0 flex-col gap-2 text-[12px] text-v2-text-text-muted">
      <span>{props.label}</span>
      {props.children as never}
    </label>
  )
}

function ModelField(props: { label: string; value: string; models: ModelOption[]; onChange: (value: string) => void }) {
  return (
    <Field label={props.label}>
      <select value={props.value} class={inputClass} onChange={(event) => props.onChange(event.currentTarget.value)}>
        <For each={props.models}>{(model) => <option value={model.value}>{model.label}</option>}</For>
      </select>
    </Field>
  )
}

const inputClass =
  "h-10 w-full rounded-[7px] border border-v2-border-border-base bg-v2-background-bg-layer-01 px-3 text-[13px] text-v2-text-text-base outline-none transition-colors placeholder:text-v2-text-text-faint focus:border-v2-border-border-focus focus:ring-1 focus:ring-v2-border-border-focus"
const textareaClass =
  "min-h-24 w-full resize-y rounded-[7px] border border-v2-border-border-base bg-v2-background-bg-layer-01 px-3 py-2.5 text-[13px] leading-5 text-v2-text-text-base outline-none transition-colors placeholder:text-v2-text-text-faint focus:border-v2-border-border-focus focus:ring-1 focus:ring-v2-border-border-focus"
