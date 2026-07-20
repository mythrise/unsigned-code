import {
  type UnsignedAccountState,
  type UnsignedQuotaLimit,
  type UnsignedTokenMutationInput,
  type UnsignedTokenSummary,
  usePlatform,
} from "@/context/platform"
import { useServerSync } from "@/context/server-sync"
import { showToast } from "@/utils/toast"
import { getFilename } from "@opencode-ai/core/util/path"
import { ButtonV2 } from "@opencode-ai/ui/v2/button-v2"
import { createEffect, createMemo, For, onCleanup, onMount, Show } from "solid-js"
import { createStore } from "solid-js/store"
import {
  formatUnsignedQuota,
  unsignedQuotaUsageRatio,
  unsignedTokenDraft,
  unsignedTokenMutation,
  upsertUnsignedProjectQuotaDraft,
  type UnsignedTokenDraft,
} from "./unsigned-keys-model"

const UNSIGNED_SITE = "https://newapi.54-249-214-114.sslip.io"
const emptyAccount = (message?: string): UnsignedAccountState => ({
  status: "unavailable",
  externalTokens: [],
  message,
})

type LocalProject = { projectID: string; projectName: string }

export default function UnsignedKeysView() {
  const platform = usePlatform()
  const serverSync = useServerSync()
  const [state, setState] = createStore<{
    account: UnsignedAccountState
    loading: boolean
    busy: string
    creating: boolean
    editingID?: number
    revealed: Record<number, string | undefined>
  }>({
    account: emptyAccount(),
    loading: true,
    busy: "",
    creating: false,
    revealed: {},
  })
  const concealTimers = new Map<number, ReturnType<typeof setTimeout>>()

  const projects = createMemo<LocalProject[]>(() => {
    const seen = new Set<string>()
    const result: LocalProject[] = []
    for (const project of serverSync().data.project) {
      const projectID = project.id || project.worktree
      if (!projectID || seen.has(projectID)) continue
      seen.add(projectID)
      result.push({
        projectID,
        projectName: project.name || getFilename(project.worktree) || project.worktree,
      })
    }
    return result
  })

  const setAccount = (account: UnsignedAccountState) => {
    setState("account", account)
    if (account.status !== "ready") {
      setState("editingID", undefined)
      setState("creating", false)
      setState("revealed", {})
    }
  }

  const load = async (refresh = false) => {
    const action = refresh ? platform.unsignedAccountRefresh : platform.unsignedAccountState
    if (!action) {
      setAccount(emptyAccount("当前运行环境未提供 unansigned 账户管理能力。请使用 unansigned 桌面端。"))
      setState("loading", false)
      return
    }

    setState("loading", true)
    setState("busy", "refresh")
    try {
      setAccount(await action())
    } catch (error) {
      const description = errorMessage(error)
      if (state.account.status !== "ready") setAccount(emptyAccount(description))
      showToast({ variant: "error", title: "无法刷新 unansigned 账户", description })
    } finally {
      setState("loading", false)
      setState("busy", "")
    }
  }

  const openConsole = () => {
    if (platform.openUnsignedPage) {
      void platform.openUnsignedPage("console")
      return
    }
    platform.openLink(`${UNSIGNED_SITE}/dashboard`)
  }

  const scheduleConceal = (id: number, secret: string) => {
    concealTimers.get(id) && clearTimeout(concealTimers.get(id))
    setState("revealed", id, secret)
    concealTimers.set(
      id,
      setTimeout(() => {
        setState("revealed", id, undefined)
        concealTimers.delete(id)
      }, 45_000),
    )
  }

  const conceal = (id: number) => {
    concealTimers.get(id) && clearTimeout(concealTimers.get(id))
    concealTimers.delete(id)
    setState("revealed", id, undefined)
  }

  const reveal = async (id: number) => {
    if (!platform.unsignedExternalKeyReveal) {
      showToast({ variant: "error", title: "当前版本不支持显示密钥" })
      return
    }
    setState("busy", `reveal:${id}`)
    try {
      const secret = await platform.unsignedExternalKeyReveal(id)
      if (!secret) throw new Error("服务器未返回密钥内容。")
      scheduleConceal(id, secret)
    } catch (error) {
      showToast({ variant: "error", title: "无法显示密钥", description: errorMessage(error) })
    } finally {
      setState("busy", "")
    }
  }

  const copySecret = async (id: number) => {
    const secret = state.revealed[id]
    if (!secret) return
    if (!(await writeClipboard(secret))) {
      showToast({ variant: "error", title: "无法复制密钥", description: "请检查系统剪贴板权限。" })
      return
    }
    conceal(id)
    showToast({ variant: "success", title: "已复制，密钥已从当前页面隐藏" })
  }

  const createToken = async (input: UnsignedTokenMutationInput) => {
    if (!platform.unsignedExternalKeyCreate) {
      showToast({ variant: "error", title: "当前版本不支持创建外用密钥" })
      return
    }
    const before = new Set(state.account.externalTokens.map((token) => token.id))
    setState("busy", "create")
    try {
      const account = await platform.unsignedExternalKeyCreate(input)
      setAccount(account)
      setState("creating", false)
      showToast({ variant: "success", title: `已创建密钥“${input.name}”` })
      const created = account.externalTokens.find((token) => !before.has(token.id))
      if (created && platform.unsignedExternalKeyReveal) await reveal(created.id)
    } catch (error) {
      showToast({ variant: "error", title: "无法创建密钥", description: errorMessage(error) })
    } finally {
      if (state.busy === "create") setState("busy", "")
    }
  }

  const updateToken = async (token: UnsignedTokenSummary, input: UnsignedTokenMutationInput, quiet = false) => {
    if (!platform.unsignedExternalKeyUpdate) {
      showToast({ variant: "error", title: "当前版本不支持更新密钥" })
      return
    }
    setState("busy", `update:${token.id}`)
    try {
      setAccount(await platform.unsignedExternalKeyUpdate(token.id, input))
      setState("editingID", undefined)
      if (!quiet)
        showToast({ variant: "success", title: token.internal ? "已更新内置密钥额度" : `已更新“${input.name}”` })
    } catch (error) {
      showToast({ variant: "error", title: "无法更新密钥", description: errorMessage(error) })
    } finally {
      setState("busy", "")
    }
  }

  const toggleToken = (token: UnsignedTokenSummary) => {
    const result = unsignedTokenMutation({ ...unsignedTokenDraft(token), enabled: !token.enabled })
    if (!result.input) return
    void updateToken(token, result.input, true)
  }

  const removeToken = async (token: UnsignedTokenSummary) => {
    if (token.internal || !platform.unsignedExternalKeyDelete) return
    if (
      typeof globalThis.confirm === "function" &&
      !globalThis.confirm(`删除外用密钥“${token.name}”？此操作无法撤销。`)
    )
      return
    setState("busy", `delete:${token.id}`)
    try {
      setAccount(await platform.unsignedExternalKeyDelete(token.id))
      conceal(token.id)
      if (state.editingID === token.id) setState("editingID", undefined)
      showToast({ variant: "success", title: `已删除“${token.name}”` })
    } catch (error) {
      showToast({ variant: "error", title: "无法删除密钥", description: errorMessage(error) })
    } finally {
      setState("busy", "")
    }
  }

  onMount(() => void load())
  onCleanup(() => concealTimers.forEach((timer) => clearTimeout(timer)))

  return (
    <section class="flex flex-col gap-8">
      <header class="flex flex-col gap-5 border-b border-v2-border-border-base pb-7 lg:flex-row lg:items-end lg:justify-between">
        <div class="max-w-[760px]">
          <div class="mb-2 font-mono text-[12px] uppercase tracking-[0.18em] text-v2-text-text-muted">API KEYS</div>
          <h2 class="text-[30px] leading-9 tracking-[-0.04em] text-v2-text-text-strong">API Key 与用量边界</h2>
          <p class="mt-3 text-[13px] leading-5 text-v2-text-text-muted">
            unansigned code 会自动绑定每位用户唯一的内置密钥。额外密钥仅用于 Claude Code、Codex 等外部工具。
          </p>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <AccountBadge account={state.account} loading={state.loading} />
          <ButtonV2
            variant="ghost-muted"
            size="normal"
            disabled={state.busy === "refresh"}
            onClick={() => void load(true)}
          >
            {state.busy === "refresh" ? "刷新中…" : "刷新账户"}
          </ButtonV2>
        </div>
      </header>

      <Show when={!state.loading || state.account.status === "ready"} fallback={<LoadingRows />}>
        <Show
          when={state.account.status === "ready"}
          fallback={
            <SignedOutState
              status={state.account.status}
              message={state.account.message}
              openConsole={openConsole}
              refresh={() => void load(true)}
              refreshing={state.busy === "refresh"}
            />
          }
        >
          <div class="flex flex-col gap-10">
            <div class="flex flex-col gap-2 border-b border-v2-border-border-base pb-5 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <div class="font-mono text-[12px] uppercase tracking-[0.14em] text-v2-text-text-faint">SIGNED IN</div>
                <p class="mt-1 text-[14px] text-v2-text-text-strong">
                  {state.account.user?.displayName || state.account.user?.username}
                </p>
                <p class="mt-1 text-[12px] text-v2-text-text-muted">登录后会自动使用此账户的内置密钥。</p>
              </div>
              <ButtonV2 variant="ghost-muted" size="normal" icon="outline-square-arrow" onClick={openConsole}>
                打开控制台
              </ButtonV2>
            </div>

            <section aria-labelledby="internal-key-title">
              <div class="mb-3 flex items-end justify-between gap-4">
                <div>
                  <h3 id="internal-key-title" class="text-[18px] tracking-[-0.02em] text-v2-text-text-strong">
                    unansigned code 内置密钥
                  </h3>
                  <p class="mt-1 text-[12px] leading-5 text-v2-text-text-muted">
                    每个账户仅一个，自动选用；不可显示、删除、改名或停用。
                  </p>
                </div>
              </div>
              <Show
                when={state.account.internalToken}
                fallback={
                  <div class="border-y border-v2-border-border-base py-10 text-center text-[13px] text-v2-text-text-muted">
                    账户尚未分配内置密钥。请刷新，或在控制台检查账户状态。
                  </div>
                }
              >
                {(token) => (
                  <TokenRow
                    token={token()}
                    internal
                    editing={state.editingID === token().id}
                    busy={state.busy}
                    projects={projects()}
                    onEdit={() => setState("editingID", state.editingID === token().id ? undefined : token().id)}
                    onSave={(input) => updateToken(token(), input)}
                    onCancel={() => setState("editingID", undefined)}
                  />
                )}
              </Show>
            </section>

            <section aria-labelledby="external-keys-title">
              <div class="mb-3 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <h3 id="external-keys-title" class="text-[18px] tracking-[-0.02em] text-v2-text-text-strong">
                    外用密钥
                  </h3>
                  <p class="mt-1 text-[12px] leading-5 text-v2-text-text-muted">
                    与内置密钥完全隔离。创建后立即复制，请勿将它提交到代码库。
                  </p>
                </div>
                <ButtonV2
                  variant={state.creating ? "ghost-muted" : "contrast"}
                  size="normal"
                  icon={state.creating ? undefined : "plus"}
                  disabled={!platform.unsignedExternalKeyCreate}
                  onClick={() => setState("creating", !state.creating)}
                >
                  {state.creating ? "收起创建器" : "创建外用密钥"}
                </ButtonV2>
              </div>

              <Show when={state.creating}>
                <div class="border-y border-v2-border-border-base bg-v2-background-bg-layer-01/40 px-4 py-6 sm:px-6">
                  <TokenEditor
                    projects={projects()}
                    saving={state.busy === "create"}
                    onCancel={() => setState("creating", false)}
                    onSave={createToken}
                  />
                </div>
              </Show>

              <Show
                when={state.account.externalTokens.length > 0}
                fallback={
                  <div class="border-y border-v2-border-border-base py-12 text-center">
                    <p class="text-[13px] text-v2-text-text-muted">尚未创建外用密钥。</p>
                    <p class="mt-1 text-[12px] text-v2-text-text-faint">桌面端依然使用上方唯一的内置密钥。</p>
                  </div>
                }
              >
                <div class="border-t border-v2-border-border-base">
                  <For each={state.account.externalTokens}>
                    {(token) => (
                      <TokenRow
                        token={token}
                        editing={state.editingID === token.id}
                        busy={state.busy}
                        secret={state.revealed[token.id]}
                        projects={projects()}
                        onEdit={() => setState("editingID", state.editingID === token.id ? undefined : token.id)}
                        onSave={(input) => updateToken(token, input)}
                        onCancel={() => setState("editingID", undefined)}
                        onToggle={() => toggleToken(token)}
                        onDelete={() => void removeToken(token)}
                        onReveal={() => void reveal(token.id)}
                        onCopy={() => void copySecret(token.id)}
                        onConceal={() => conceal(token.id)}
                      />
                    )}
                  </For>
                </div>
              </Show>
            </section>
          </div>
        </Show>
      </Show>
    </section>
  )
}

function AccountBadge(props: { account: UnsignedAccountState; loading: boolean }) {
  const label = () => {
    if (props.loading) return "正在同步"
    if (props.account.status === "ready") return "账户已连接"
    if (props.account.status === "signed-out") return "未登录"
    return "服务不可用"
  }
  return (
    <span class="inline-flex items-center gap-2 rounded-full border border-v2-border-border-base px-3 py-1.5 text-[12px] text-v2-text-text-muted">
      <span
        class="size-1.5 rounded-full"
        classList={{
          "bg-v2-icon-icon-base": props.account.status === "ready" && !props.loading,
          "animate-pulse bg-v2-icon-icon-muted motion-reduce:animate-none": props.loading,
          "bg-v2-icon-icon-faint": props.account.status !== "ready" && !props.loading,
        }}
      />
      {label()}
    </span>
  )
}

function SignedOutState(props: {
  status: UnsignedAccountState["status"]
  message?: string
  refreshing: boolean
  openConsole: () => void
  refresh: () => void
}) {
  return (
    <div class="grid gap-8 border-y border-v2-border-border-base py-10 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
      <div class="max-w-[720px]">
        <div class="font-mono text-[12px] uppercase tracking-[0.16em] text-v2-text-text-faint">
          {props.status === "signed-out" ? "SIGN IN REQUIRED" : "ACCOUNT UNAVAILABLE"}
        </div>
        <h3 class="mt-2 text-[24px] tracking-[-0.03em] text-v2-text-text-strong">
          {props.status === "signed-out" ? "先登录 unansigned 控制台" : "暂时无法读取账户"}
        </h3>
        <p class="mt-3 text-[13px] leading-6 text-v2-text-text-muted">
          {props.message ||
            (props.status === "signed-out"
              ? "注册成功时会自动分配内置密钥；已注册用户登录后会自动选用原有密钥。"
              : "请检查网络或账户服务，然后重新刷新。")}
        </p>
      </div>
      <div class="flex flex-wrap gap-2 lg:justify-end">
        <ButtonV2 variant="contrast" size="normal" icon="outline-square-arrow" onClick={props.openConsole}>
          打开控制台
        </ButtonV2>
        <ButtonV2 variant="ghost-muted" size="normal" disabled={props.refreshing} onClick={props.refresh}>
          {props.refreshing ? "刷新中…" : "我已登录，刷新"}
        </ButtonV2>
      </div>
    </div>
  )
}

function LoadingRows() {
  return (
    <div class="border-y border-v2-border-border-base" aria-label="正在读取 API Key" aria-busy="true">
      <For each={[0, 1, 2]}>
        {() => (
          <div class="grid animate-pulse gap-4 border-b border-v2-border-border-base py-6 last:border-b-0 motion-reduce:animate-none sm:grid-cols-[minmax(0,1fr)_280px]">
            <div class="h-4 w-52 rounded bg-v2-background-bg-layer-03" />
            <div class="h-4 w-full rounded bg-v2-background-bg-layer-02" />
          </div>
        )}
      </For>
    </div>
  )
}

function TokenRow(props: {
  token: UnsignedTokenSummary
  internal?: boolean
  editing: boolean
  busy: string
  secret?: string
  projects: LocalProject[]
  onEdit: () => void
  onSave: (input: UnsignedTokenMutationInput) => Promise<void>
  onCancel: () => void
  onToggle?: () => void
  onDelete?: () => void
  onReveal?: () => void
  onCopy?: () => void
  onConceal?: () => void
}) {
  const busy = () => props.busy.endsWith(`:${props.token.id}`)
  return (
    <article class="border-y border-v2-border-border-base first:border-t last:border-b sm:border-b-0 sm:last:border-b">
      <div class="grid gap-5 py-5 lg:grid-cols-[minmax(220px,0.8fr)_minmax(360px,1.2fr)_auto] lg:items-center">
        <div class="min-w-0">
          <div class="flex min-w-0 items-center gap-2">
            <h4 class="truncate text-[14px] font-medium text-v2-text-text-strong">{props.token.name}</h4>
            <span class="shrink-0 rounded-full border border-v2-border-border-base px-2 py-0.5 text-[11px] text-v2-text-text-muted">
              {props.internal ? "系统内置" : props.token.enabled ? "启用" : "已停用"}
            </span>
          </div>
          <div class="mt-1 flex items-center gap-2">
            <code class="truncate font-mono text-[12px] text-v2-text-text-muted">{props.token.keyMask}</code>
            <Show when={props.token.expiresAt}>
              <span class="shrink-0 text-[11px] text-v2-text-text-faint">
                至 {formatDate(props.token.expiresAt!)} 有效
              </span>
            </Show>
          </div>
        </div>

        <QuotaSummary token={props.token} />

        <div class="flex flex-wrap items-center gap-1.5 lg:justify-end">
          <Show when={!props.internal}>
            <ButtonV2 variant="ghost-muted" size="small" disabled={busy()} onClick={props.onReveal}>
              {props.busy === `reveal:${props.token.id}` ? "读取中…" : "显示一次"}
            </ButtonV2>
            <ButtonV2 variant="ghost-muted" size="small" disabled={busy()} onClick={props.onToggle}>
              {props.token.enabled ? "停用" : "启用"}
            </ButtonV2>
          </Show>
          <ButtonV2 variant="ghost-muted" size="small" icon="edit" disabled={busy()} onClick={props.onEdit}>
            {props.editing ? "收起" : props.internal ? "编辑额度" : "编辑"}
          </ButtonV2>
          <Show when={!props.internal}>
            <ButtonV2
              variant="ghost-muted"
              size="small"
              icon="trash"
              aria-label={`删除密钥 ${props.token.name}`}
              disabled={busy()}
              onClick={props.onDelete}
            />
          </Show>
        </div>
      </div>

      <Show when={props.secret}>
        {(secret) => (
          <div class="mb-5 flex flex-col gap-3 border-y border-v2-border-border-strong bg-v2-background-bg-layer-02 px-4 py-4 sm:flex-row sm:items-center">
            <div class="min-w-0 flex-1">
              <div class="font-mono text-[11px] uppercase tracking-[0.12em] text-v2-text-text-faint">一次性显示</div>
              <code class="mt-1 block select-all break-all font-mono text-[12px] leading-5 text-v2-text-text-strong">
                {secret()}
              </code>
              <p class="mt-1 text-[11px] text-v2-text-text-muted">
                45 秒后自动隐藏；复制成功后会立即清除页面中的明文。
              </p>
            </div>
            <div class="flex shrink-0 gap-2">
              <ButtonV2 variant="contrast" size="normal" icon="outline-copy" onClick={props.onCopy}>
                复制并隐藏
              </ButtonV2>
              <ButtonV2 variant="ghost-muted" size="normal" onClick={props.onConceal}>
                隐藏
              </ButtonV2>
            </div>
          </div>
        )}
      </Show>

      <Show when={props.editing}>
        <div class="border-t border-v2-border-border-base bg-v2-background-bg-layer-01/40 px-4 py-6 sm:px-6">
          <TokenEditor
            token={props.token}
            internal={props.internal}
            projects={props.projects}
            saving={props.busy === `update:${props.token.id}`}
            onCancel={props.onCancel}
            onSave={props.onSave}
          />
        </div>
      </Show>
    </article>
  )
}

function QuotaSummary(props: { token: UnsignedTokenSummary }) {
  return (
    <div class="grid grid-cols-3 gap-x-5 gap-y-2">
      <QuotaMetric label="每日" quota={props.token.day} />
      <QuotaMetric label="每周" quota={props.token.week} />
      <QuotaMetric label="每月" quota={props.token.month} />
    </div>
  )
}

function QuotaMetric(props: { label: string; quota: UnsignedQuotaLimit }) {
  const ratio = () => unsignedQuotaUsageRatio(props.quota)
  return (
    <div class="min-w-0">
      <div class="font-mono text-[10px] uppercase tracking-[0.08em] text-v2-text-text-faint">{props.label}</div>
      <div class="mt-0.5 truncate font-mono text-[12px] text-v2-text-text-base">
        <Show when={props.quota.usedUSD !== undefined} fallback={formatUnsignedQuota(props.quota)}>
          ${formatNumber(props.quota.usedUSD!)} / {formatUnsignedQuota(props.quota)}
        </Show>
      </div>
      <Show when={ratio() !== undefined}>
        <div class="mt-1 h-px overflow-hidden bg-v2-background-bg-layer-03">
          <span
            class="block h-full bg-v2-icon-icon-base transition-[width] duration-200 motion-reduce:transition-none"
            style={{ width: `${ratio()! * 100}%` }}
          />
        </div>
      </Show>
    </div>
  )
}

function TokenEditor(props: {
  token?: UnsignedTokenSummary
  internal?: boolean
  projects: LocalProject[]
  saving: boolean
  onSave: (input: UnsignedTokenMutationInput) => Promise<void>
  onCancel: () => void
}) {
  const initial = unsignedTokenDraft(props.token)
  if (props.projects[0]) {
    initial.projects = upsertUnsignedProjectQuotaDraft(initial.projects, props.projects[0])
  }
  const [draft, setDraft] = createStore<UnsignedTokenDraft>(initial)
  const [local, setLocal] = createStore({
    projectID: props.projects[0]?.projectID ?? draft.projects[0]?.projectID ?? "",
    error: "",
  })
  const projectOptions = createMemo(() => {
    const result = [...props.projects]
    const seen = new Set(result.map((project) => project.projectID))
    for (const project of draft.projects) {
      if (seen.has(project.projectID)) continue
      seen.add(project.projectID)
      result.push({ projectID: project.projectID, projectName: project.projectName })
    }
    return result
  })
  const selectedProjectIndex = createMemo(() =>
    draft.projects.findIndex((project) => project.projectID === local.projectID),
  )

  createEffect(() => {
    if (local.projectID) return
    const project = projectOptions()[0]
    if (!project) return
    setDraft("projects", (items) => upsertUnsignedProjectQuotaDraft(items, project))
    setLocal("projectID", project.projectID)
  })

  const selectProject = (projectID: string) => {
    const project = projectOptions().find((item) => item.projectID === projectID)
    if (!project) return
    setDraft("projects", (items) => upsertUnsignedProjectQuotaDraft(items, project))
    setLocal("projectID", projectID)
    setLocal("error", "")
  }

  const save = async (event: SubmitEvent) => {
    event.preventDefault()
    const result = unsignedTokenMutation(draft)
    if (!result.input) {
      setLocal("error", result.error || "请检查额度配置。")
      return
    }
    setLocal("error", "")
    await props.onSave(result.input)
  }

  return (
    <form class="flex flex-col gap-6" onSubmit={(event) => void save(event)}>
      <div class="grid gap-5 md:grid-cols-2">
        <label class="flex flex-col gap-2 text-[12px] text-v2-text-text-muted">
          <span>密钥名称</span>
          <input
            autofocus={!props.internal}
            value={draft.name}
            maxLength={50}
            disabled={props.internal}
            onInput={(event) => {
              setDraft("name", event.currentTarget.value)
              setLocal("error", "")
            }}
            placeholder="例如：Claude Code 开发环境"
            class={inputClass}
          />
          <Show when={props.internal}>
            <span class="text-[11px] text-v2-text-text-faint">内置密钥名称由 unansigned code 管理。</span>
          </Show>
        </label>
        <Show when={!props.internal}>
          <label class="flex flex-col gap-2 text-[12px] text-v2-text-text-muted">
            <span>到期日期（可选）</span>
            <input
              type="date"
              value={draft.expiresAt}
              onInput={(event) => setDraft("expiresAt", event.currentTarget.value)}
              class={inputClass}
            />
            <span class="text-[11px] text-v2-text-text-faint">留空表示不自动到期。</span>
          </label>
        </Show>
      </div>

      <div>
        <div class="mb-3">
          <h5 class="text-[14px] text-v2-text-text-strong">默认额度</h5>
          <p class="mt-1 text-[11px] leading-5 text-v2-text-text-muted">
            未设置项目专属额度的请求使用此 USD 边界；留空表示不限，0 表示立即阻止。
          </p>
        </div>
        <QuotaFields
          value={draft}
          onChange={(period, value) => {
            setDraft(period, value)
            setLocal("error", "")
          }}
        />
      </div>

      <Show when={props.projects.length > 0 || props.internal}>
        <div class="border-t border-v2-border-border-base pt-5">
          <div class="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h5 class="text-[14px] text-v2-text-text-strong">本地项目额度</h5>
              <p class="mt-1 text-[11px] leading-5 text-v2-text-text-muted">
                为已打开的项目设置专属边界；项目专属额度会覆盖上方默认额度。
              </p>
            </div>
            <Show when={projectOptions().length > 0}>
              <label class="flex min-w-[240px] flex-col gap-1.5 text-[11px] text-v2-text-text-muted">
                <span>项目</span>
                <select
                  value={local.projectID}
                  class={inputClass}
                  onChange={(event) => selectProject(event.currentTarget.value)}
                >
                  <option value="" disabled>
                    选择项目
                  </option>
                  <For each={projectOptions()}>
                    {(project) => <option value={project.projectID}>{project.projectName}</option>}
                  </For>
                </select>
              </label>
            </Show>
          </div>

          <Show
            when={projectOptions().length > 0}
            fallback={
              <div class="mt-4 border-y border-v2-border-border-base py-6 text-center text-[12px] text-v2-text-text-muted">
                当前没有已打开的本地项目。打开项目后再返回设置项目额度。
              </div>
            }
          >
            <Show when={selectedProjectIndex() >= 0}>
              <div class="mt-4">
                <QuotaFields
                  value={draft.projects[selectedProjectIndex()]}
                  onChange={(period, value) => {
                    setDraft("projects", selectedProjectIndex(), period, value)
                    setLocal("error", "")
                  }}
                />
              </div>
            </Show>
          </Show>
        </div>
      </Show>

      <Show when={local.error}>
        <p class="text-[12px] leading-5 text-v2-text-text-base" role="alert">
          {local.error}
        </p>
      </Show>

      <div class="flex flex-wrap items-center justify-end gap-2 border-t border-v2-border-border-base pt-5">
        <ButtonV2 type="button" variant="ghost-muted" size="normal" disabled={props.saving} onClick={props.onCancel}>
          取消
        </ButtonV2>
        <ButtonV2 type="submit" variant="contrast" size="normal" disabled={props.saving}>
          {props.saving ? "保存中…" : props.internal ? "保存额度" : props.token ? "保存密钥" : "创建密钥"}
        </ButtonV2>
      </div>
    </form>
  )
}

function QuotaFields(props: {
  value: { day: string; week: string; month: string }
  onChange: (period: "day" | "week" | "month", value: string) => void
}) {
  const fields = [
    { id: "day", label: "每日", placeholder: "不限" },
    { id: "week", label: "每周", placeholder: "不限" },
    { id: "month", label: "每月", placeholder: "不限" },
  ] as const
  return (
    <div class="grid border border-v2-border-border-base sm:grid-cols-3">
      <For each={fields}>
        {(field) => (
          <label class="flex min-w-0 items-center gap-3 border-b border-v2-border-border-base px-3 py-3 last:border-b-0 sm:border-b-0 sm:border-r sm:last:border-r-0">
            <span class="shrink-0 text-[12px] text-v2-text-text-muted">{field.label}</span>
            <span class="flex min-w-0 flex-1 items-center gap-1 font-mono text-[12px] text-v2-text-text-faint">
              $
              <input
                type="number"
                inputmode="decimal"
                min="0"
                step="0.01"
                value={props.value[field.id]}
                onInput={(event) => props.onChange(field.id, event.currentTarget.value)}
                placeholder={field.placeholder}
                class="h-7 min-w-0 flex-1 bg-transparent font-mono text-[12px] text-v2-text-text-base outline-none placeholder:text-v2-text-text-faint"
              />
            </span>
          </label>
        )}
      </For>
    </div>
  )
}

const inputClass =
  "h-10 w-full rounded-[7px] border border-v2-border-border-base bg-v2-background-bg-layer-01 px-3 text-[13px] text-v2-text-text-base outline-none transition-colors motion-reduce:transition-none disabled:cursor-not-allowed disabled:text-v2-text-text-faint placeholder:text-v2-text-text-faint focus:border-v2-border-border-focus focus:ring-1 focus:ring-v2-border-border-focus"

function formatNumber(value: number) {
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(value)
}

function formatDate(value: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat("zh-CN", { year: "numeric", month: "2-digit", day: "2-digit" }).format(date)
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error)
}

async function writeClipboard(value: string) {
  const clipboard = typeof navigator === "undefined" ? undefined : navigator.clipboard
  if (clipboard?.writeText) {
    const copied = await clipboard.writeText(value).then(
      () => true,
      () => false,
    )
    if (copied) return true
  }

  const body = typeof document === "undefined" ? undefined : document.body
  if (!body) return false
  const textarea = document.createElement("textarea")
  textarea.value = value
  textarea.setAttribute("readonly", "")
  textarea.style.position = "fixed"
  textarea.style.opacity = "0"
  body.appendChild(textarea)
  textarea.select()
  const copied = document.execCommand("copy")
  body.removeChild(textarea)
  return copied
}
