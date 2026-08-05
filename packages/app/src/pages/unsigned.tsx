import { usePlatform } from "@/context/platform"
import { useServerSync } from "@/context/server-sync"
import { useProviders } from "@/hooks/use-providers"
import { showToast } from "@/utils/toast"
import { ButtonV2 } from "@opencode-ai/ui/v2/button-v2"
import { Icon } from "@opencode-ai/ui/v2/icon"
import { Icon as LegacyIcon } from "@opencode-ai/ui/icon"
import { useNavigate, useParams } from "@solidjs/router"
import { createEffect, createMemo, For, Show } from "solid-js"
import { createStore } from "solid-js/store"
import {
  createUnsignedClusterMember,
  disableUnsignedClusterAgents,
  mergeUnsignedClusterAgents,
  parseUnsignedClusters,
  removeUnsignedClusterMember,
  type UnsignedClusterDraft,
  type UnsignedClusterMode,
} from "./unsigned-agent-cluster"
import UnsignedSkinsView from "./unsigned-skins"
import UnsignedKeysView from "./unsigned-keys"
import ApiSwitchView from "./unsigned-api-switch"
import { consumeUnsignedReturnPath } from "@/utils/unsigned-navigation"

const UNSIGNED_SITE = "https://newapi.54-249-214-114.sslip.io"
const sections = [
  { id: "models", label: "模型广场" },
  { id: "console", label: "控制台" },
  { id: "docs", label: "文档" },
  { id: "agents", label: "Agent 集群" },
  { id: "keys", label: "API Key 管理" },
  { id: "skins", label: "皮肤" },
  { id: "api-switch", label: "API 配置切换" },
] as const

type Section = (typeof sections)[number]["id"]

type ClusterTemplate = {
  id: string
  name: string
  description: string
  mode: UnsignedClusterMode
  managerPrompt: string
  members: Array<{ name: string; role: string; prompt: string }>
}

// These are compact, product-safe adaptations of the local
// `agency-agents` roles (engineering-code-reviewer, engineering-software-
// architect, engineering-rapid-prototyper, engineering-senior-developer,
// product-manager, design-ux-researcher and testing specialists). The
// installed desktop app carries the distilled prompts, so it does not depend
// on the user's absolute filesystem path at runtime.

const clusterModes: Array<{ id: UnsignedClusterMode; label: string; description: string }> = [
  { id: "sequential", label: "顺序", description: "成员按清单顺序接力，后一步可使用前一步结果。" },
  { id: "parallel", label: "并行", description: "协调 Agent 同轮调用全部成员，再统一汇总。" },
  { id: "dispatch", label: "调度", description: "按任务选择必要成员，自动处理并行与依赖。" },
]

const clusterTemplates: ClusterTemplate[] = [
  {
    id: "agency-code-review",
    name: "代码审查",
    description: "按正确性、安全、性能和测试覆盖拆开审查，再汇总阻断项。",
    mode: "parallel",
    managerPrompt:
      "以建设性导师的方式审查。先给总体印象，再按 🔴 阻断、🟡 建议、💭 细节排序；每条都说明证据、影响和可验证的修复方向。",
    members: [
      {
        name: "Code Reviewer",
        role: "检查逻辑、边界条件和 API 契约",
        prompt:
          "像导师一样做一次完整审查：先给总体印象，再按 🔴 阻断、🟡 建议、💭 细节排序；引用具体路径、输入和失败分支，解释为什么是问题，并区分真实缺陷与风格偏好。",
      },
      {
        name: "Security Engineer",
        role: "检查信任边界、权限和敏感数据",
        prompt:
          "优先寻找可利用的注入、越权、泄露和信任边界问题；写清攻击路径、影响、证据和最小修复，不要把未经验证的猜测当成漏洞。",
      },
      {
        name: "Performance Benchmarker",
        role: "检查并发、资源使用和性能回归",
        prompt:
          "检查并发、N+1、资源生命周期和明显回归；只报告可观察或可推导的风险，并给出可复现的测量、基准或剖析建议。",
      },
      {
        name: "Test Results Analyzer",
        role: "检查测试覆盖、回归保护和可验证性",
        prompt:
          "根据改动风险检查测试覆盖和回归保护；列出缺失的关键场景，给出最小可执行的测试步骤，并区分测试失败、环境问题与产品缺陷。",
      },
    ],
  },
  {
    id: "agency-solution-design",
    name: "方案设计",
    description: "从问题边界、架构取舍到用户流程，形成可执行的技术方案。",
    mode: "sequential",
    managerPrompt:
      "先澄清问题和约束，再比较至少两种方案，明确取舍、失败模式和演进路径；最后给出可落地的 ADR 风格结论。",
    members: [
      {
        name: "Software Architect",
        role: "拆解领域、边界和系统约束",
        prompt: "先从问题和约束出发，识别领域边界、模块职责、依赖方向和关键不变量；避免为了抽象而抽象。",
      },
      {
        name: "Architecture Decision Analyst",
        role: "比较架构选项和质量属性",
        prompt: "至少比较两种可行方案，明确复杂度、可靠性、性能、可维护性和可逆性取舍；记录选择了什么以及放弃了什么。",
      },
      {
        name: "UX Researcher",
        role: "验证用户路径和可用性风险",
        prompt: "从真实用户任务和研究问题出发，标出关键触点、摩擦、可用性证据和无障碍要求；把假设与已验证事实分开。",
      },
    ],
  },
  {
    id: "agency-innovation",
    name: "创新发散",
    description: "产品、体验和快速原型多视角并行，避免只得到一个保守答案。",
    mode: "parallel",
    managerPrompt: "先发散再收敛：区分洞察、假设、可验证实验和最终推荐；不要把未经验证的想法伪装成事实。",
    members: [
      {
        name: "Rapid Prototyper",
        role: "提出最小可验证原型和实验",
        prompt: "聚焦核心假设，提出 1–3 天内可验证的最小原型；定义成功/失败指标、反馈收集方式和从原型走向生产的路径。",
      },
      {
        name: "Product Manager",
        role: "分析用户价值、采用阻力和优先级",
        prompt:
          "先问清用户问题而不是接受表面方案；从用户任务、证据和现有替代方案出发，明确价值、非目标、采用阻力、成功指标和最窄切入点。",
      },
      {
        name: "UX Researcher",
        role: "探索使用场景和体验机会",
        prompt: "绘制关键用户旅程，提出能被观察、测试和量化的体验改进；主动检查包容性与无障碍风险。",
      },
      {
        name: "Reality Checker",
        role: "压力测试可行性、成本和失败条件",
        prompt: "主动挑战假设，列出最可能失败的地方、成本与证据缺口，并给出下一步验证方法。",
      },
    ],
  },
  {
    id: "agency-implementation",
    name: "代码完成",
    description: "从计划到实现、自测和审查，适合直接推进一个完整开发任务。",
    mode: "dispatch",
    managerPrompt: "按任务需要调度最小成员集合；实现后必须报告改动、验证命令、剩余风险和未完成项。",
    members: [
      {
        name: "Software Architect",
        role: "确定改动边界、接口和落地顺序",
        prompt: "先阅读现有架构与约束，输出简短执行计划、接口边界、验收标准和可回滚的落地顺序。",
      },
      {
        name: "Senior Developer",
        role: "实现功能并保持现有代码风格",
        prompt: "按计划实现，优先复用已有组件，避免无关重构；保持现有风格，并记录关键技术决定和未决风险。",
      },
      {
        name: "Test Results Analyzer",
        role: "运行测试、类型检查和回归验证",
        prompt: "选择与改动风险匹配的测试、类型检查和回归集合；报告失败原因、可复现步骤，并区分环境故障与实现问题。",
      },
      {
        name: "Code Reviewer",
        role: "做最终正确性、安全和维护性审查",
        prompt: "以阻断项优先的格式复核实现，确认没有遗漏的边界、权限、性能和维护性问题，并给出可验证的修复方向。",
      },
    ],
  },
  {
    id: "development",
    name: "开发小队",
    description: "从约束、实现到审查的顺序交付。",
    mode: "sequential",
    managerPrompt: "如果 Reviewer 发现阻断问题，先让 Builder 修正，再输出最终结论。",
    members: [
      { name: "Planner", role: "拆解需求、边界与验收标准", prompt: "先确认约束，再给出可执行计划和验收清单。" },
      { name: "Builder", role: "按计划实现并完成自测", prompt: "遵循现有架构与代码风格，报告改动和验证结果。" },
      { name: "Reviewer", role: "审查正确性、安全性与回归风险", prompt: "优先报告阻断问题，并给出可验证的修复建议。" },
    ],
  },
  {
    id: "research",
    name: "研究小队",
    description: "多视角并行研究，由协调 Agent 汇总结论。",
    mode: "parallel",
    managerPrompt: "明确区分共同结论、分歧、证据缺口和下一步验证。",
    members: [
      { name: "技术研究员", role: "调查技术实现、限制与替代方案", prompt: "给出来源、关键事实和技术取舍。" },
      { name: "产品研究员", role: "分析用户流程、竞品与产品价值", prompt: "从用户任务出发，指出机会和采用阻力。" },
      { name: "风险审查员", role: "识别安全、成本与交付风险", prompt: "按影响和发生概率排序，并给出缓解措施。" },
    ],
  },
  {
    id: "review",
    name: "代码审查",
    description: "按需调度正确性、性能和安全专家。",
    mode: "dispatch",
    managerPrompt: "只调度与本次 diff 有关的专家；相互独立的审查并行执行。",
    members: [
      { name: "Correctness", role: "检查逻辑、边界条件与测试覆盖", prompt: "引用具体代码位置，区分缺陷与建议。" },
      { name: "Performance", role: "检查性能、资源使用与并发风险", prompt: "只报告可观察或可推导的性能问题。" },
      { name: "Security", role: "检查信任边界、权限与敏感数据", prompt: "按可利用性和影响排序安全发现。" },
    ],
  },
]

const fallbackAgentModel = "unsigned/gpt-5.6-sol"

function isSection(value: string | undefined): value is Section {
  return sections.some((section) => section.id === value)
}

export default function UnsignedPage() {
  const params = useParams<{ section?: string }>()
  const platform = usePlatform()
  const navigate = useNavigate()
  const section = createMemo<Section>(() => (isSection(params.section) ? params.section : "models"))
  const title = createMemo(() => sections.find((item) => item.id === section())?.label ?? "unassigned")

  const returnToWorkspace = () => navigate(consumeUnsignedReturnPath())

  return (
    <div class="h-full w-full overflow-auto bg-v2-background-bg-deep text-v2-text-text-base">
      <div class="mx-auto flex min-h-full w-full max-w-[1280px] flex-col px-5 pb-12 pt-8 lg:px-10 lg:pt-10">
        <header class="mb-7 flex min-h-10 items-center justify-between gap-4 border-b border-v2-border-border-base pb-5">
          <button
            type="button"
            class="group inline-flex min-w-0 items-center gap-2 rounded-[7px] px-2 py-1.5 text-[13px] text-v2-text-text-muted transition-colors hover:bg-v2-background-bg-layer-01 hover:text-v2-text-text-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-v2-border-border-focus motion-reduce:transition-none"
            aria-label="返回进入前的工作页面"
            onClick={returnToWorkspace}
          >
            <LegacyIcon name="arrow-left" size="small" />
            <span>返回工作台</span>
          </button>
          <span class="truncate text-[11px] uppercase tracking-[0.18em] text-v2-text-text-faint">{title()}</span>
        </header>
        <main class="flex-1">
          <Show when={section() === "models"}>
            <ModelsView />
          </Show>
          <Show when={section() === "console"}>
            <ExternalResource
              eyebrow="ACCOUNT"
              title="控制台"
              description="查看余额、用量、API 密钥、订单与请求记录。桌面端使用隔离的账户窗口保存登录会话，远程页面无法访问本地文件或桌面命令。"
              action="打开控制台"
              onOpen={() => openResource(platform, "console", `${UNSIGNED_SITE}/dashboard`)}
              details={["余额与用量", "API 密钥", "请求记录", "订单与账单"]}
            />
          </Show>
          <Show when={section() === "docs"}>
            <ExternalResource
              eyebrow="HANDBOOK"
              title="新手使用指南"
              description="从模型选择、桌面端使用到常见错误处理的 unassigned 官方文档。"
              action="打开文档"
              onOpen={() => openResource(platform, "docs", `${UNSIGNED_SITE}/docs`)}
              details={["快速开始", "模型说明", "桌面端", "故障排查"]}
            />
          </Show>
          <Show when={section() === "agents"}>
            <AgentsView />
          </Show>
          <Show when={section() === "keys"}>
            <UnsignedKeysView />
          </Show>
          <Show when={section() === "skins"}>
            <UnsignedSkinsView />
          </Show>
          <Show when={section() === "api-switch"}>
            <ApiSwitchView />
          </Show>
        </main>
      </div>
    </div>
  )
}

function ModelsView() {
  const platform = usePlatform()
  const navigate = useNavigate()
  const providers = useProviders()
  const serverSync = useServerSync()
  const [state, setState] = createStore({ search: "", saving: "" })
  const provider = createMemo(() => providers.all().get("unsigned"))
  const connected = createMemo(() => providers.connected().some((item) => item.id === "unsigned"))
  const catalogSize = createMemo(() => Object.keys(provider()?.models ?? {}).length)
  const models = createMemo(() => {
    const query = state.search.trim().toLowerCase()
    const items = Object.values(provider()?.models ?? {}).sort((a, b) => a.name.localeCompare(b.name))
    if (!query) return items
    return items.filter((model) => `${model.id} ${model.name} ${model.family}`.toLowerCase().includes(query))
  })

  const useModel = async (modelID: string, name: string) => {
    if (!connected()) {
      showToast({
        title: "请先登录 unassigned 账户",
        description: "登录后桌面端会自动分配并选用唯一的内置密钥。",
      })
      navigate("/unsigned/keys")
      return
    }
    const value = `unsigned/${modelID}`
    setState("saving", modelID)
    await serverSync()
      .updateConfig({ model: value })
      .then(() => {
        serverSync().set("config", "model", value)
        showToast({ variant: "success", title: `已将 ${name} 设为默认模型` })
      })
      .catch((error: unknown) => {
        showToast({
          variant: "error",
          title: "无法更新默认模型",
          description: error instanceof Error ? error.message : String(error),
        })
      })
      .finally(() => setState("saving", ""))
  }

  return (
    <section class="flex flex-col gap-6">
      <div class="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
        <div class="max-w-[680px]">
          <div class="mb-2 font-mono text-[12px] uppercase tracking-[0.18em] text-v2-text-text-muted">MODELS</div>
          <h2 class="text-[28px] leading-9 tracking-[-0.04em] text-v2-text-text-strong">为当前任务选择模型</h2>
          <p class="mt-2 text-[13px] leading-5 text-v2-text-text-muted">
            模型目录由 unassigned 服务器在桌面端启动时同步；断网时使用随安装包提供的回退目录。
          </p>
        </div>
        <div class="flex flex-wrap items-center gap-2 lg:justify-end">
          <span class="inline-flex items-center gap-2 rounded-full border border-v2-border-border-base px-3 py-1.5 text-[12px] text-v2-text-text-muted">
            <span
              class="size-1.5 rounded-full"
              classList={{ "bg-v2-icon-icon-base": connected(), "bg-v2-icon-icon-faint": !connected() }}
            />
            {connected() ? "内置密钥已自动选用" : "等待账户登录"}
          </span>
          <ButtonV2
            variant="ghost-muted"
            size="normal"
            icon="outline-square-arrow"
            onClick={() => openResource(platform, "models", `${UNSIGNED_SITE}/pricing`)}
          >
            完整模型广场
          </ButtonV2>
          <ButtonV2
            variant={connected() ? "ghost-muted" : "contrast"}
            size="normal"
            onClick={() => navigate("/unsigned/keys")}
          >
            账户与额度
          </ButtonV2>
        </div>
      </div>

      <label class="flex max-w-[560px] flex-col gap-2 text-[12px] text-v2-text-text-muted">
        <span>搜索模型</span>
        <span class="relative block">
          <span class="pointer-events-none absolute inset-y-0 left-3 flex items-center text-v2-icon-icon-muted">
            <Icon name="magnifying-glass" size="small" />
          </span>
          <input
            type="search"
            value={state.search}
            onInput={(event) => setState("search", event.currentTarget.value)}
            placeholder="输入模型名称、ID 或系列"
            class="h-10 w-full rounded-[8px] border border-v2-border-border-base bg-v2-background-bg-layer-01 pl-10 pr-3 text-[13px] text-v2-text-text-base outline-none transition-colors motion-reduce:transition-none placeholder:text-v2-text-text-faint focus:border-v2-border-border-focus focus:ring-1 focus:ring-v2-border-border-focus"
          />
        </span>
      </label>

      <Show
        when={models().length > 0}
        fallback={
          <div class="border-y border-v2-border-border-base py-14 text-center text-[13px] text-v2-text-text-muted">
            <p>
              {state.search.trim()
                ? `没有找到与“${state.search.trim()}”匹配的模型。`
                : catalogSize() === 0
                  ? "尚未获取到 unassigned 模型目录。"
                  : "当前筛选条件下没有可用模型。"}
            </p>
            <Show when={state.search.trim()}>
              <button
                type="button"
                class="mt-3 rounded-[7px] px-3 py-2 text-v2-text-text-base hover:bg-v2-background-bg-layer-01 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-v2-border-border-focus"
                onClick={() => setState("search", "")}
              >
                清除搜索
              </button>
            </Show>
          </div>
        }
      >
        <div class="border-t border-v2-border-border-base">
          <For each={models()}>
            {(model) => {
              const active = () => serverSync().data.config.model === `unsigned/${model.id}`
              return (
                <article class="group grid gap-4 border-b border-v2-border-border-base py-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(340px,1fr)_auto] lg:items-center">
                  <div class="min-w-0">
                    <div class="flex min-w-0 items-center gap-3">
                      <span class="flex size-8 shrink-0 items-center justify-center rounded-[9px] border border-v2-border-border-muted bg-v2-background-bg-layer-02 text-v2-icon-icon-base">
                        <Icon name="grid-plus" size="small" />
                      </span>
                      <div class="min-w-0">
                        <h3 class="truncate text-[14px] font-medium text-v2-text-text-strong">{model.name}</h3>
                        <div class="truncate font-mono text-[12px] text-v2-text-text-muted">{model.id}</div>
                      </div>
                      <Show when={active()}>
                        <span class="rounded-full border border-v2-border-border-strong px-2 py-0.5 text-[12px] text-v2-text-text-base">
                          默认
                        </span>
                      </Show>
                    </div>
                  </div>

                  <div class="grid grid-cols-2 gap-x-6 gap-y-2 text-[12px] sm:grid-cols-4">
                    <Metric label="输入 / 1M" value={money(model.cost?.input ?? 0)} />
                    <Metric label="输出 / 1M" value={money(model.cost?.output ?? 0)} />
                    <Metric label="上下文" value={tokens(model.limit?.context ?? 0)} />
                    <Metric label="能力" value={model.capabilities?.reasoning ? "推理" : "通用"} />
                  </div>

                  <ButtonV2
                    variant={active() ? "ghost-muted" : "neutral"}
                    size="normal"
                    disabled={active() || state.saving === model.id}
                    aria-label={
                      active()
                        ? `${model.name} 已是默认模型`
                        : state.saving === model.id
                          ? `正在将 ${model.name} 设为默认模型`
                          : `将 ${model.name} 设为默认模型`
                    }
                    onClick={() => void useModel(model.id, model.name)}
                  >
                    {active() ? "正在使用" : state.saving === model.id ? "保存中…" : "设为默认"}
                  </ButtonV2>
                </article>
              )
            }}
          </For>
        </div>
      </Show>
    </section>
  )
}

function Metric(props: { label: string; value: string }) {
  return (
    <div class="min-w-0">
      <div class="truncate font-mono text-[12px] uppercase tracking-[0.06em] text-v2-text-text-faint">
        {props.label}
      </div>
      <div class="mt-0.5 truncate font-mono text-[12px] text-v2-text-text-base">{props.value}</div>
    </div>
  )
}

function ExternalResource(props: {
  eyebrow: string
  title: string
  description: string
  action: string
  onOpen: () => void
  details: string[]
}) {
  return (
    <section class="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(360px,0.72fr)] lg:items-start">
      <div class="max-w-[720px]">
        <div class="mb-3 font-mono text-[12px] tracking-[0.18em] text-v2-text-text-muted">{props.eyebrow}</div>
        <h2 class="text-[40px] leading-[1.05] tracking-[-0.05em] text-v2-text-text-strong">{props.title}</h2>
        <p class="mt-5 max-w-[620px] text-[14px] leading-6 text-v2-text-text-muted">{props.description}</p>
        <ButtonV2 class="mt-7" variant="contrast" size="large" icon="outline-square-arrow" onClick={props.onOpen}>
          {props.action}
        </ButtonV2>
      </div>
      <div class="border-y border-v2-border-border-base">
        <For each={props.details}>
          {(detail, index) => (
            <div class="flex items-center gap-4 border-b border-v2-border-border-base py-4 last:border-b-0">
              <span class="font-mono text-[12px] text-v2-text-text-faint">0{index() + 1}</span>
              <span class="text-[13px] text-v2-text-text-base">{detail}</span>
            </div>
          )}
        </For>
      </div>
    </section>
  )
}

function AgentsView() {
  const providers = useProviders()
  const serverSync = useServerSync()
  const provider = createMemo(() => providers.all().get("unsigned"))
  const connected = createMemo(() => providers.connected().some((item) => item.id === "unsigned"))
  const providerModels = createMemo(() =>
    Object.values(provider()?.models ?? {})
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((model) => ({ value: `unsigned/${model.id}`, label: model.name })),
  )
  const [state, setState] = createStore<{
    draft: UnsignedClusterDraft
    source: string
    saving: boolean
    deleting: boolean
    feedback: string
  }>({
    draft: blankClusterDraft(fallbackAgentModel),
    source: "blank",
    saving: false,
    deleting: false,
    feedback: "",
  })
  const savedClusters = createMemo(() => parseUnsignedClusters(serverSync().data.config.agent ?? {}))
  const modelOptions = createMemo(() => {
    const result = [...providerModels()]
    const known = new Set(result.map((model) => model.value))
    const configured = [state.draft.manager.model, ...state.draft.members.map((member) => member.model)]
    for (const model of configured) {
      if (!model.startsWith("unsigned/") || known.has(model)) continue
      result.push({ value: model, label: `${model.slice("unsigned/".length)}（已保存）` })
      known.add(model)
    }
    if (result.length === 0) result.push({ value: fallbackAgentModel, label: "gpt-5.6-sol" })
    return result
  })
  const selectedSaved = createMemo(() => savedClusters().find((cluster) => cluster.draft.id === state.draft.id))
  let initialized = false

  createEffect(() => {
    if (!serverSync().data.ready || initialized) return
    initialized = true
    const saved = savedClusters()[0]
    if (saved) {
      setState("draft", cloneClusterDraft(saved.draft))
      setState("source", `saved:${saved.draft.id}`)
      return
    }
    const model = providerModels()[0]?.value ?? fallbackAgentModel
    setState("draft", blankClusterDraft(model))
  })

  const markDirty = () => {
    initialized = true
    setState("feedback", "")
  }

  const loadDraft = (draft: UnsignedClusterDraft, source: string) => {
    initialized = true
    setState("draft", cloneClusterDraft(draft))
    setState("source", source)
    setState("feedback", "")
  }

  const loadTemplate = (template: ClusterTemplate) => {
    loadDraft(templateClusterDraft(template, modelOptions()), `template:${template.id}`)
  }

  const addMember = () => {
    const options = modelOptions()
    setState("draft", "members", (members) => [
      ...members,
      createUnsignedClusterMember(
        members,
        options.map((model) => model.value),
      ),
    ])
    markDirty()
  }

  const removeMember = (memberID: string) => {
    setState("draft", "members", (members) => removeUnsignedClusterMember(members, memberID))
    markDirty()
  }

  const save = async (event: SubmitEvent) => {
    event.preventDefault()
    if (state.saving || state.deleting) return
    const error = validateClusterDraft(state.draft)
    if (error) {
      setState("feedback", error)
      showToast({ variant: "error", title: "无法保存 Agent 集群", description: error })
      return
    }

    const draft = normalizeClusterDraft(state.draft)
    setState("saving", true)
    setState("feedback", "正在保存…")
    try {
      const nextAgents = mergeUnsignedClusterAgents(serverSync().data.config.agent ?? {}, draft)
      await serverSync().updateConfig({ agent: nextAgents })
      serverSync().set("config", "agent", nextAgents)
      await serverSync().refreshAgents()
      setState("draft", cloneClusterDraft(draft))
      setState("source", `saved:${draft.id}`)
      setState("feedback", `已保存「${draft.name}」。协调 Agent 和成员现已写入本地运行时配置。`)
      showToast({ variant: "success", title: `已保存 Agent 集群「${draft.name}」` })
    } catch (error) {
      const description = error instanceof Error ? error.message : String(error)
      setState("feedback", `保存失败：${description}`)
      showToast({ variant: "error", title: "无法保存 Agent 集群", description })
    } finally {
      setState("saving", false)
    }
  }

  const removeCluster = async () => {
    const saved = selectedSaved()
    if (!saved || state.saving || state.deleting) return
    if (typeof globalThis.confirm === "function" && !globalThis.confirm(`删除 Agent 集群「${saved.draft.name}」？`)) {
      return
    }

    const nextAgents = disableUnsignedClusterAgents(serverSync().data.config.agent ?? {}, saved.draft.id)
    setState("deleting", true)
    setState("feedback", "正在删除…")
    try {
      await serverSync().updateConfig({ agent: nextAgents })
      serverSync().set("config", "agent", nextAgents)
      await serverSync().refreshAgents()
      const remaining = parseUnsignedClusters(nextAgents)
      const nextDraft = remaining[0]?.draft ?? blankClusterDraft(providerModels()[0]?.value ?? fallbackAgentModel)
      setState("draft", cloneClusterDraft(nextDraft))
      setState("source", remaining[0] ? `saved:${remaining[0].draft.id}` : "blank")
      setState("feedback", `已删除「${saved.draft.name}」，其他 Agent 配置保持不变。`)
      showToast({ variant: "success", title: `已删除 Agent 集群「${saved.draft.name}」` })
    } catch (error) {
      const description = error instanceof Error ? error.message : String(error)
      setState("feedback", `删除失败：${description}`)
      showToast({ variant: "error", title: "无法删除 Agent 集群", description })
    } finally {
      setState("deleting", false)
    }
  }

  return (
    <section class="flex flex-col gap-8">
      <div class="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
        <div class="max-w-[760px]">
          <div class="mb-2 font-mono text-[12px] uppercase tracking-[0.18em] text-v2-text-text-muted">
            AGENT CLUSTERS
          </div>
          <h2 class="text-[30px] leading-9 tracking-[-0.04em] text-v2-text-text-strong">组合可直接运行的 Agent 小队</h2>
          <p class="mt-3 text-[13px] leading-5 text-v2-text-text-muted">
            为每位成员选择 unassigned 模型并定义职责。保存后，协调 Agent 可在会话的 Agent 选择器中直接使用。
          </p>
          <p class="mt-2 text-[12px] leading-5 text-v2-text-text-faint">
            内置角色提示词取自本机 agency-agents 的工程、产品、UX
            与测试角色，并已压缩为适合中转站模型直接执行的版本；保存前仍可自由编辑。
          </p>
        </div>
        <span class="inline-flex w-fit items-center gap-2 rounded-full border border-v2-border-border-base px-3 py-1.5 text-[12px] text-v2-text-text-muted">
          <span
            class="size-1.5 rounded-full"
            classList={{ "bg-v2-icon-icon-base": connected(), "bg-v2-icon-icon-faint": !connected() }}
          />
          {connected() ? "unassigned 内置密钥已自动选用" : "登录后自动选用内置密钥"}
        </span>
      </div>

      <div class="grid gap-3 border-y border-v2-border-border-base py-4 md:grid-cols-2" aria-label="Agent 集群调用方式">
        <div class="flex gap-3">
          <span class="font-mono text-[12px] text-v2-text-text-faint">01</span>
          <p class="text-[12px] leading-5 text-v2-text-text-muted">
            <strong class="font-medium text-v2-text-text-base">调用整个集群：</strong>保存时勾选“创建协调
            Agent”，回到工作台，在输入框底部选择集群协调 Agent；它会按顺序、并行或调度模式调用成员。
          </p>
        </div>
        <div class="flex gap-3">
          <span class="font-mono text-[12px] text-v2-text-text-faint">02</span>
          <p class="text-[12px] leading-5 text-v2-text-text-muted">
            <strong class="font-medium text-v2-text-text-base">调用单个成员：</strong>在输入框输入 <code>@</code>
            ，从补全列表点选成员，再描述任务。不要手敲完整显示名；未创建协调 Agent 时只能这样逐个调用。
          </p>
        </div>
      </div>

      <div class="grid border-y border-v2-border-border-base lg:grid-cols-[280px_minmax(0,1fr)]">
        <aside class="border-b border-v2-border-border-base lg:border-b-0 lg:border-r" aria-label="Agent 集群来源">
          <div class="px-4 pb-2 pt-5 font-mono text-[12px] uppercase tracking-[0.14em] text-v2-text-text-faint">
            模板
          </div>
          <div class="border-b border-v2-border-border-base">
            <For each={clusterTemplates}>
              {(template) => (
                <button
                  type="button"
                  class="w-full border-t border-v2-border-border-base px-4 py-4 text-left transition-colors motion-reduce:transition-none hover:bg-v2-background-bg-layer-01 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-v2-border-border-focus"
                  classList={{ "bg-v2-background-bg-layer-02": state.source === `template:${template.id}` }}
                  aria-pressed={state.source === `template:${template.id}`}
                  onClick={() => loadTemplate(template)}
                >
                  <span class="block text-[14px] text-v2-text-text-strong">{template.name}</span>
                  <span class="mt-1 block text-[12px] leading-5 text-v2-text-text-muted">{template.description}</span>
                </button>
              )}
            </For>
            <button
              type="button"
              class="w-full border-t border-v2-border-border-base px-4 py-4 text-left transition-colors motion-reduce:transition-none hover:bg-v2-background-bg-layer-01 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-v2-border-border-focus"
              classList={{ "bg-v2-background-bg-layer-02": state.source === "blank" }}
              aria-pressed={state.source === "blank"}
              onClick={() => loadDraft(blankClusterDraft(modelOptions()[0]?.value ?? fallbackAgentModel), "blank")}
            >
              <span class="block text-[14px] text-v2-text-text-strong">自定义集群</span>
              <span class="mt-1 block text-[12px] leading-5 text-v2-text-text-muted">从一个空白成员草稿开始。</span>
            </button>
          </div>

          <div class="flex items-center justify-between px-4 pb-2 pt-5">
            <span class="font-mono text-[12px] uppercase tracking-[0.14em] text-v2-text-text-faint">已保存</span>
            <span class="font-mono text-[12px] text-v2-text-text-faint">{savedClusters().length}</span>
          </div>
          <Show
            when={savedClusters().length > 0}
            fallback={<p class="px-4 pb-5 text-[12px] leading-5 text-v2-text-text-muted">还没有已保存的集群。</p>}
          >
            <div class="pb-3">
              <For each={savedClusters()}>
                {(cluster) => (
                  <button
                    type="button"
                    class="grid w-full grid-cols-[minmax(0,1fr)_auto] gap-3 border-t border-v2-border-border-base px-4 py-3 text-left transition-colors motion-reduce:transition-none hover:bg-v2-background-bg-layer-01 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-v2-border-border-focus"
                    classList={{ "bg-v2-background-bg-layer-02": state.draft.id === cluster.draft.id }}
                    aria-pressed={state.draft.id === cluster.draft.id}
                    onClick={() => loadDraft(cluster.draft, `saved:${cluster.draft.id}`)}
                  >
                    <span class="min-w-0">
                      <span class="block truncate text-[13px] text-v2-text-text-strong">{cluster.draft.name}</span>
                      <span class="mt-0.5 block text-[12px] text-v2-text-text-muted">
                        {cluster.draft.members.length} 名成员
                      </span>
                    </span>
                    <span class="text-[12px] text-v2-text-text-faint">{clusterModeLabel(cluster.draft.mode)}</span>
                  </button>
                )}
              </For>
            </div>
          </Show>
        </aside>

        <form class="min-w-0 px-4 py-6 sm:px-6 lg:px-8" onSubmit={(event) => void save(event)}>
          <div class="flex flex-col gap-5 border-b border-v2-border-border-base pb-6 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <div class="font-mono text-[12px] uppercase tracking-[0.14em] text-v2-text-text-faint">
                {selectedSaved() ? "SAVED CLUSTER" : "DRAFT"}
              </div>
              <h3 class="mt-1 text-[22px] tracking-[-0.03em] text-v2-text-text-strong">编辑集群配置</h3>
              <p class="mt-2 max-w-[620px] text-[12px] leading-5 text-v2-text-text-muted">
                保存会合并到现有 config.agent；其他用户 Agent 不会被替换。
              </p>
            </div>
            <div class="flex shrink-0 items-center gap-2">
              <Show when={selectedSaved()}>
                <ButtonV2
                  type="button"
                  variant="danger"
                  size="normal"
                  disabled={state.saving || state.deleting}
                  onClick={() => void removeCluster()}
                >
                  {state.deleting ? "删除中…" : "删除集群"}
                </ButtonV2>
              </Show>
              <ButtonV2 type="submit" variant="contrast" size="normal" disabled={state.saving || state.deleting}>
                {state.saving ? "保存中…" : "保存集群"}
              </ButtonV2>
            </div>
          </div>

          <div class="grid gap-6 border-b border-v2-border-border-base py-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
            <label class="flex flex-col gap-2 text-[12px] text-v2-text-text-muted">
              <span>集群名称</span>
              <input
                value={state.draft.name}
                onInput={(event) => {
                  setState("draft", "name", event.currentTarget.value)
                  markDirty()
                }}
                placeholder="例如：发布审查小队"
                class={unsignedInputClass}
              />
            </label>
            <div>
              <div class="mb-2 text-[12px] text-v2-text-text-muted">执行模式</div>
              <div class="grid border border-v2-border-border-base sm:grid-cols-3" role="group" aria-label="执行模式">
                <For each={clusterModes}>
                  {(mode) => (
                    <button
                      type="button"
                      class="border-b border-v2-border-border-base px-3 py-3 text-left transition-colors motion-reduce:transition-none last:border-b-0 hover:bg-v2-background-bg-layer-01 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-v2-border-border-focus sm:border-b-0 sm:border-r sm:last:border-r-0"
                      classList={{ "bg-v2-background-bg-layer-03": state.draft.mode === mode.id }}
                      aria-pressed={state.draft.mode === mode.id}
                      onClick={() => {
                        setState("draft", "mode", mode.id)
                        markDirty()
                      }}
                    >
                      <span class="block text-[13px] text-v2-text-text-strong">{mode.label}</span>
                      <span class="mt-1 block text-[12px] leading-4 text-v2-text-text-muted">{mode.description}</span>
                    </button>
                  )}
                </For>
              </div>
            </div>
          </div>

          <div class="border-b border-v2-border-border-base py-6">
            <label class="flex cursor-pointer items-start gap-3">
              <input
                type="checkbox"
                checked={state.draft.manager.enabled}
                onChange={(event) => {
                  setState("draft", "manager", "enabled", event.currentTarget.checked)
                  markDirty()
                }}
                class="mt-0.5 size-4 accent-white"
              />
              <span>
                <span class="block text-[14px] text-v2-text-text-strong">创建协调 Agent</span>
                <span class="mt-1 block text-[12px] leading-5 text-v2-text-text-muted">
                  作为 primary Agent 出现在选择器中，并按当前执行模式调用本集群成员。
                </span>
              </span>
            </label>

            <Show when={state.draft.manager.enabled}>
              <div class="mt-5 grid gap-5 md:grid-cols-2">
                <AgentModelField
                  label="协调 Agent 模型"
                  value={state.draft.manager.model}
                  models={modelOptions()}
                  onChange={(value) => {
                    setState("draft", "manager", "model", value)
                    markDirty()
                  }}
                />
                <label class="flex flex-col gap-2 text-[12px] text-v2-text-text-muted md:row-span-2">
                  <span>补充协调规则</span>
                  <textarea
                    value={state.draft.manager.prompt}
                    onInput={(event) => {
                      setState("draft", "manager", "prompt", event.currentTarget.value)
                      markDirty()
                    }}
                    placeholder="例如：发现冲突时先要求成员复核，再给出最终结论。"
                    class={unsignedTextareaClass}
                  />
                </label>
                <p class="text-[12px] leading-5 text-v2-text-text-faint">
                  系统会自动生成成员清单、task 权限和顺序/并行/调度指令。
                </p>
              </div>
            </Show>
          </div>

          <div class="py-6">
            <div class="flex items-end justify-between gap-4">
              <div>
                <h3 class="text-[18px] tracking-[-0.02em] text-v2-text-text-strong">成员</h3>
                <p class="mt-1 text-[12px] leading-5 text-v2-text-text-muted">
                  每位成员保存为 subagent，并固定使用所选 unassigned 模型。
                </p>
              </div>
              <ButtonV2 type="button" variant="ghost-muted" size="normal" icon="plus" onClick={addMember}>
                添加成员
              </ButtonV2>
            </div>

            <Show
              when={state.draft.members.length > 0}
              fallback={
                <div class="mt-5 border-y border-v2-border-border-base py-10 text-center text-[12px] text-v2-text-text-muted">
                  集群至少需要一名成员。点击“添加成员”继续。
                </div>
              }
            >
              <div class="mt-5 border-t border-v2-border-border-base">
                <For each={state.draft.members}>
                  {(member, index) => (
                    <fieldset class="border-b border-v2-border-border-base py-6">
                      <legend class="sr-only">成员 {index() + 1}</legend>
                      <div class="mb-4 flex items-center justify-between gap-4">
                        <div class="flex min-w-0 items-center gap-3">
                          <span class="font-mono text-[12px] text-v2-text-text-faint">
                            {String(index() + 1).padStart(2, "0")}
                          </span>
                          <span class="truncate text-[14px] text-v2-text-text-strong">
                            {member.name || "未命名成员"}
                          </span>
                        </div>
                        <ButtonV2
                          type="button"
                          variant="ghost-muted"
                          size="normal"
                          icon="trash"
                          aria-label={`删除成员 ${member.name || index() + 1}`}
                          onClick={() => removeMember(member.id)}
                        />
                      </div>

                      <div class="grid gap-5 md:grid-cols-2">
                        <label class="flex flex-col gap-2 text-[12px] text-v2-text-text-muted">
                          <span>成员名称</span>
                          <input
                            value={member.name}
                            onInput={(event) => {
                              setState("draft", "members", index(), "name", event.currentTarget.value)
                              markDirty()
                            }}
                            placeholder="例如：Security Reviewer"
                            class={unsignedInputClass}
                          />
                        </label>
                        <label class="flex flex-col gap-2 text-[12px] text-v2-text-text-muted">
                          <span>角色与职责</span>
                          <input
                            value={member.role}
                            onInput={(event) => {
                              setState("draft", "members", index(), "role", event.currentTarget.value)
                              markDirty()
                            }}
                            placeholder="例如：检查权限、输入边界与敏感数据"
                            class={unsignedInputClass}
                          />
                        </label>
                        <AgentModelField
                          label="unassigned 模型"
                          value={member.model}
                          models={modelOptions()}
                          onChange={(value) => {
                            setState("draft", "members", index(), "model", value)
                            markDirty()
                          }}
                        />
                        <label class="flex flex-col gap-2 text-[12px] text-v2-text-text-muted md:row-span-2">
                          <span>系统提示词</span>
                          <textarea
                            value={member.prompt}
                            onInput={(event) => {
                              setState("draft", "members", index(), "prompt", event.currentTarget.value)
                              markDirty()
                            }}
                            placeholder="说明工作方法、输出格式和质量标准。"
                            class={unsignedTextareaClass}
                          />
                        </label>
                      </div>
                    </fieldset>
                  )}
                </For>
              </div>
            </Show>
          </div>

          <div class="flex flex-col gap-4 border-t border-v2-border-border-base pt-5 sm:flex-row sm:items-center sm:justify-between">
            <p class="min-h-5 text-[12px] leading-5 text-v2-text-text-muted" role="status" aria-live="polite">
              {state.feedback || "保存后可在工作台选择协调 Agent，或通过 task 调用成员 Agent。"}
            </p>
            <ButtonV2 type="submit" variant="contrast" size="normal" disabled={state.saving || state.deleting}>
              {state.saving ? "保存中…" : "保存集群"}
            </ButtonV2>
          </div>
        </form>
      </div>
    </section>
  )
}

function AgentModelField(props: {
  label: string
  value: string
  models: Array<{ value: string; label: string }>
  onChange: (value: string) => void
}) {
  return (
    <label class="flex flex-col gap-2 text-[12px] text-v2-text-text-muted">
      <span>{props.label}</span>
      <select
        value={props.value}
        onChange={(event) => props.onChange(event.currentTarget.value)}
        class={unsignedInputClass}
      >
        <For each={props.models}>{(model) => <option value={model.value}>{model.label}</option>}</For>
      </select>
    </label>
  )
}

const unsignedInputClass =
  "h-10 w-full rounded-[7px] border border-v2-border-border-base bg-v2-background-bg-layer-01 px-3 text-[13px] text-v2-text-text-base outline-none transition-colors motion-reduce:transition-none placeholder:text-v2-text-text-faint focus:border-v2-border-border-focus focus:ring-1 focus:ring-v2-border-border-focus"
const unsignedTextareaClass =
  "min-h-28 w-full resize-y rounded-[7px] border border-v2-border-border-base bg-v2-background-bg-layer-01 px-3 py-2.5 text-[13px] leading-5 text-v2-text-text-base outline-none transition-colors motion-reduce:transition-none placeholder:text-v2-text-text-faint focus:border-v2-border-border-focus focus:ring-1 focus:ring-v2-border-border-focus"

function unsignedDraftID() {
  const uuid = globalThis.crypto?.randomUUID?.()
  if (uuid) return uuid.replaceAll("-", "").slice(0, 12)
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`
}

function cloneClusterDraft(draft: UnsignedClusterDraft): UnsignedClusterDraft {
  return {
    ...draft,
    manager: { ...draft.manager },
    members: draft.members.map((member) => ({ ...member })),
  }
}

function blankClusterDraft(model: string): UnsignedClusterDraft {
  return {
    id: unsignedDraftID(),
    name: "自定义小队",
    mode: "dispatch",
    manager: { enabled: true, model, prompt: "" },
    members: [
      {
        id: unsignedDraftID(),
        name: "成员 1",
        role: "说明该成员负责的工作",
        model,
        prompt: "说明执行方式、输出格式和完成标准。",
      },
    ],
  }
}

function templateClusterDraft(template: ClusterTemplate, models: Array<{ value: string }>): UnsignedClusterDraft {
  const fallback = models[0]?.value ?? fallbackAgentModel
  return {
    id: unsignedDraftID(),
    name: template.name,
    mode: template.mode,
    manager: { enabled: true, model: fallback, prompt: template.managerPrompt },
    members: template.members.map((member, index) => ({
      id: unsignedDraftID(),
      ...member,
      model: models[index % models.length]?.value ?? fallback,
    })),
  }
}

function validateClusterDraft(draft: UnsignedClusterDraft): string | undefined {
  if (!draft.name.trim()) return "请输入集群名称。"
  if (draft.members.length === 0) return "集群至少需要一名成员。"
  if (draft.manager.enabled && !draft.manager.model.startsWith("unsigned/")) {
    return "请为协调 Agent 选择 unassigned 模型。"
  }

  const names = new Set<string>()
  for (const [index, member] of draft.members.entries()) {
    if (!member.name.trim()) return `请输入成员 ${index + 1} 的名称。`
    if (!member.role.trim()) return `请输入成员 ${index + 1} 的角色与职责。`
    if (!member.model.startsWith("unsigned/")) return `请为成员 ${index + 1} 选择 unassigned 模型。`
    const name = member.name.trim().toLocaleLowerCase()
    if (names.has(name)) return `成员名称“${member.name.trim()}”重复，请使用不同名称。`
    names.add(name)
  }
  return undefined
}

function normalizeClusterDraft(draft: UnsignedClusterDraft): UnsignedClusterDraft {
  return {
    ...cloneClusterDraft(draft),
    name: draft.name.trim(),
    manager: { ...draft.manager, prompt: draft.manager.prompt.trim() },
    members: draft.members.map((member) => ({
      ...member,
      name: member.name.trim(),
      role: member.role.trim(),
      prompt: member.prompt.trim(),
    })),
  }
}

function clusterModeLabel(mode: UnsignedClusterMode) {
  return clusterModes.find((item) => item.id === mode)?.label ?? mode
}

function money(value: number) {
  if (!Number.isFinite(value) || value === 0) return "—"
  return `$${new Intl.NumberFormat("en-US", { maximumFractionDigits: 3 }).format(value)}`
}

function tokens(value: number) {
  if (!Number.isFinite(value) || value === 0) return "—"
  if (value >= 1_000_000) return `${value / 1_000_000}M`
  if (value >= 1_000) return `${Math.round(value / 1_000)}K`
  return String(value)
}

function openResource(platform: ReturnType<typeof usePlatform>, page: "console" | "models" | "docs", fallback: string) {
  if (platform.openUnsignedPage) {
    void platform.openUnsignedPage(page)
    return
  }
  platform.openLink(fallback)
}
