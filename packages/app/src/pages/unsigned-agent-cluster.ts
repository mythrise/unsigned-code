import type { AgentConfig } from "@opencode-ai/sdk/v2"

export type UnsignedClusterMode = "sequential" | "parallel" | "dispatch"

export type UnsignedClusterMember = {
  id: string
  name: string
  role: string
  model: string
  prompt: string
}

export type UnsignedClusterDraft = {
  id: string
  name: string
  mode: UnsignedClusterMode
  manager: {
    enabled: boolean
    model: string
    prompt: string
  }
  members: UnsignedClusterMember[]
}

export type UnsignedClusterTemplate = {
  id: string
  name: string
  description: string
  mode: UnsignedClusterMode
  managerPrompt: string
  members: Array<{ name: string; role: string; prompt: string }>
}

export const UNSIGNED_FALLBACK_AGENT_MODEL = "unsigned/gpt-5.6-sol"

export const UNSIGNED_QUICK_CLUSTER_TEMPLATES: UnsignedClusterTemplate[] = [
  {
    id: "agency-code-review",
    name: "代码审查",
    description: "正确性、安全、性能与测试并行审查。",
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
    description: "从问题边界到架构取舍形成落地方案。",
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
    description: "产品、体验与原型多视角并行发散。",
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
    description: "计划、实现、自测与终审一体推进。",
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
]

export function unsignedDraftID() {
  const uuid = globalThis.crypto?.randomUUID?.()
  if (uuid) return uuid.replaceAll("-", "").slice(0, 12)
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`
}

export function unsignedQuickClusterID(templateID: string) {
  return `quick${templateID.toLowerCase().replace(/[^a-z0-9]/g, "")}`
}

export function cloneUnsignedClusterDraft(draft: UnsignedClusterDraft): UnsignedClusterDraft {
  return {
    ...draft,
    manager: { ...draft.manager },
    members: draft.members.map((member) => ({ ...member })),
  }
}

export function createUnsignedBlankClusterDraft(model = UNSIGNED_FALLBACK_AGENT_MODEL): UnsignedClusterDraft {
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

export function createUnsignedClusterMember(
  members: readonly UnsignedClusterMember[],
  models: readonly string[],
): UnsignedClusterMember {
  const names = new Set(members.map((member) => member.name.trim().toLocaleLowerCase()))
  let number = 1
  while (names.has(`成员 ${number}`.toLocaleLowerCase())) number += 1

  const model =
    (models.length > 0 ? models[members.length % models.length] : undefined) ?? UNSIGNED_FALLBACK_AGENT_MODEL
  return {
    id: unsignedDraftID(),
    name: `成员 ${number}`,
    role: "说明该成员负责的工作",
    model,
    prompt: "说明执行方式、输出格式和完成标准。",
  }
}

export function removeUnsignedClusterMember(
  members: readonly UnsignedClusterMember[],
  memberID: string,
): UnsignedClusterMember[] {
  return members.filter((member) => member.id !== memberID)
}

export function createUnsignedTemplateClusterDraft(
  template: UnsignedClusterTemplate,
  models: string[],
  options: { id?: string } = {},
): UnsignedClusterDraft {
  const fallback = models[0] ?? UNSIGNED_FALLBACK_AGENT_MODEL
  return {
    id: options.id ?? unsignedDraftID(),
    name: template.name,
    mode: template.mode,
    manager: { enabled: true, model: fallback, prompt: template.managerPrompt },
    members: template.members.map((member, index) => ({
      id: unsignedDraftID(),
      ...member,
      model: models[index % models.length] ?? fallback,
    })),
  }
}

export function normalizeUnsignedClusterDraft(draft: UnsignedClusterDraft): UnsignedClusterDraft {
  return {
    ...cloneUnsignedClusterDraft(draft),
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

export function validateUnsignedClusterDraft(draft: UnsignedClusterDraft): string | undefined {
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

export type UnsignedAgentRecord = Record<string, AgentConfig | undefined>

export type SavedUnsignedCluster = {
  draft: UnsignedClusterDraft
  agentIDs: string[]
}

type ClusterMarker = {
  clusterID: string
  clusterName: string
  kind: "manager" | "member"
  mode: UnsignedClusterMode
  memberID?: string
  memberName?: string
  role?: string
  order?: number
  managerPrompt?: string
}

const AGENT_PREFIX = "unsigned_cluster__"
const MARKER_PREFIX = "<!-- unsigned-cluster:v1:"
const MARKER_PATTERN = /^<!-- unsigned-cluster:v1:([^\s]+) -->\n?/
const AGENT_PATTERN = /^unsigned_cluster__([a-z0-9]+)__(manager|member__([a-z0-9]+))$/

export function unsignedManagerAgentID(clusterID: string) {
  return `${AGENT_PREFIX}${clusterID}__manager`
}

export function unsignedMemberAgentID(clusterID: string, memberID: string) {
  return `${AGENT_PREFIX}${clusterID}__member__${memberID}`
}

function displayNamePart(value: string, fallback: string) {
  const cleaned = value
    .trim()
    .replace(/[\\*?![\]{}()]/g, "-")
    .replace(/\s+/g, " ")
  return Array.from(cleaned || fallback)
    .slice(0, 36)
    .join("")
}

export function unsignedManagerDisplayName(draft: UnsignedClusterDraft) {
  return `${displayNamePart(draft.name, "Agent 集群")}／协调 · ${draft.id.slice(0, 6)}`
}

export function unsignedMemberDisplayName(draft: UnsignedClusterDraft, member: UnsignedClusterMember) {
  const cluster = displayNamePart(draft.name, "Agent 集群")
  const name = displayNamePart(member.name, "成员")
  return `${cluster}／${name} · ${draft.id.slice(0, 4)}${member.id.slice(0, 4)}`
}

function parseAgentID(
  agentID: string,
): { clusterID: string; kind: "manager" | "member"; memberID?: string } | undefined {
  const match = agentID.match(AGENT_PATTERN)
  if (!match) return undefined
  return {
    clusterID: match[1],
    kind: match[2] === "manager" ? ("manager" as const) : ("member" as const),
    memberID: match[3],
  }
}

function markerPrompt(marker: ClusterMarker, prompt: string) {
  return `${MARKER_PREFIX}${encodeURIComponent(JSON.stringify(marker))} -->\n${prompt}`.trimEnd()
}

function readMarker(prompt: unknown) {
  if (typeof prompt !== "string") return { prompt: "" }
  const match = prompt.match(MARKER_PATTERN)
  if (!match) return { prompt }

  try {
    const marker: unknown = JSON.parse(decodeURIComponent(match[1]))
    if (!isClusterMarker(marker)) return { prompt }
    return { marker, prompt: prompt.slice(match[0].length) }
  } catch {
    return { prompt }
  }
}

function isClusterMarker(value: unknown): value is ClusterMarker {
  if (!value || typeof value !== "object") return false
  const clusterID = Reflect.get(value, "clusterID")
  const clusterName = Reflect.get(value, "clusterName")
  const kind = Reflect.get(value, "kind")
  const mode = Reflect.get(value, "mode")
  const memberID = Reflect.get(value, "memberID")
  const memberName = Reflect.get(value, "memberName")
  const role = Reflect.get(value, "role")
  const order = Reflect.get(value, "order")
  const managerPrompt = Reflect.get(value, "managerPrompt")
  return (
    typeof clusterID === "string" &&
    typeof clusterName === "string" &&
    (kind === "manager" || kind === "member") &&
    isClusterMode(mode) &&
    (memberID === undefined || typeof memberID === "string") &&
    (memberName === undefined || typeof memberName === "string") &&
    (role === undefined || typeof role === "string") &&
    (order === undefined || typeof order === "number") &&
    (managerPrompt === undefined || typeof managerPrompt === "string")
  )
}

function isClusterMode(value: unknown): value is UnsignedClusterMode {
  return value === "sequential" || value === "parallel" || value === "dispatch"
}

function configuredName(config: AgentConfig | undefined) {
  return typeof config?.name === "string" ? config.name : undefined
}

function configuredModel(config: AgentConfig | undefined) {
  return typeof config?.model === "string" && config.model.startsWith("unsigned/") ? config.model : ""
}

function managerInstructions(draft: UnsignedClusterDraft) {
  const roster = draft.members
    .map((member, index) => {
      const displayName = unsignedMemberDisplayName(draft, member)
      return `${index + 1}. \`${displayName}\`：${member.role}`
    })
    .join("\n")

  const method =
    draft.mode === "sequential"
      ? "使用 task 工具严格按清单顺序逐个调用成员；等待当前成员返回后，再把必要上下文交给下一位成员。"
      : draft.mode === "parallel"
        ? "使用 task 工具在同一轮并行调用全部成员；等待所有结果返回后统一校验、去重并汇总。"
        : "先判断任务所需能力，再使用 task 工具调度最小必要成员集合；独立工作并行，有依赖的工作按依赖顺序执行。"

  return [
    `你是「${draft.name}」的协调 Agent。`,
    method,
    "只可把工作委派给下列集群成员，并在最终答复中整合结果、指出冲突与未完成项。",
    roster,
    draft.manager.prompt.trim() ? `补充协调规则：\n${draft.manager.prompt.trim()}` : "",
  ]
    .filter(Boolean)
    .join("\n\n")
}

export function serializeUnsignedCluster(draft: UnsignedClusterDraft, previousTaskSubjects: string[] = []) {
  const agents: UnsignedAgentRecord = {}
  const memberDisplayNames = draft.members.map((member) => unsignedMemberDisplayName(draft, member))

  if (draft.manager.enabled) {
    const task: Record<string, "allow" | "deny"> = { "*": "deny" }
    for (const subject of previousTaskSubjects) task[subject] = "deny"
    for (const displayName of memberDisplayNames) task[displayName] = "allow"

    const marker: ClusterMarker = {
      clusterID: draft.id,
      clusterName: draft.name,
      kind: "manager",
      mode: draft.mode,
      managerPrompt: draft.manager.prompt,
    }
    agents[unsignedManagerAgentID(draft.id)] = {
      name: unsignedManagerDisplayName(draft),
      description: `${draft.name} 的协调 Agent，负责按集群执行模式委派并汇总任务。`,
      mode: "primary",
      model: draft.manager.model,
      prompt: markerPrompt(marker, managerInstructions(draft)),
      permission: { task },
      disable: false,
    }
  }

  draft.members.forEach((member, order) => {
    const marker: ClusterMarker = {
      clusterID: draft.id,
      clusterName: draft.name,
      kind: "member",
      mode: draft.mode,
      memberID: member.id,
      memberName: member.name,
      role: member.role,
      order,
    }
    agents[unsignedMemberAgentID(draft.id, member.id)] = {
      name: unsignedMemberDisplayName(draft, member),
      description: member.role,
      mode: "subagent",
      model: member.model,
      prompt: markerPrompt(marker, member.prompt),
      permission: { task: "deny" },
      disable: false,
    }
  })

  return agents
}

export function unsignedClusterAgentIDs(agents: UnsignedAgentRecord, clusterID: string) {
  return Object.entries(agents).flatMap(([agentID, config]) => {
    const parsedID = parseAgentID(agentID)
    if (!parsedID || parsedID.clusterID !== clusterID || !config) return []
    const marker = readMarker(config.prompt).marker
    if (!marker || marker.clusterID !== clusterID || marker.kind !== parsedID.kind) return []
    if (parsedID.kind === "member" && marker.memberID !== parsedID.memberID) return []
    return [agentID]
  })
}

export function mergeUnsignedClusterAgents(agents: UnsignedAgentRecord, draft: UnsignedClusterDraft) {
  const previousAgentIDs = unsignedClusterAgentIDs(agents, draft.id)
  const ownedAgentIDs = new Set(previousAgentIDs)
  const previousTaskSubjects = previousAgentIDs.flatMap((agentID) => {
    const parsed = parseAgentID(agentID)
    if (parsed?.kind !== "member") return []
    const name = configuredName(agents[agentID])
    return name ? [agentID, name] : [agentID]
  })
  const generated = serializeUnsignedCluster(draft, previousTaskSubjects)
  const conflicts = Object.keys(generated).filter(
    (agentID) => Object.prototype.hasOwnProperty.call(agents, agentID) && !ownedAgentIDs.has(agentID),
  )
  if (conflicts.length > 0) {
    throw new Error(`Agent ID 冲突：${conflicts.join("、")}已存在且不属于当前集群，未保存任何更改。`)
  }
  const next: UnsignedAgentRecord = { ...agents }

  for (const agentID of previousAgentIDs) {
    if (generated[agentID]) continue
    next[agentID] = { ...agents[agentID], disable: true }
  }
  for (const [agentID, config] of Object.entries(generated)) {
    next[agentID] = { ...agents[agentID], ...config }
  }
  return next
}

export function disableUnsignedClusterAgents(agents: UnsignedAgentRecord, clusterID: string) {
  const next: UnsignedAgentRecord = { ...agents }
  for (const agentID of unsignedClusterAgentIDs(agents, clusterID)) {
    next[agentID] = { ...agents[agentID], disable: true }
  }
  return next
}

export function parseUnsignedClusters(agents: UnsignedAgentRecord): SavedUnsignedCluster[] {
  const groups = new Map<
    string,
    {
      agentIDs: string[]
      manager?: { config: AgentConfig; marker?: ClusterMarker }
      members: Array<{ config: AgentConfig; marker?: ClusterMarker; prompt: string; memberID: string }>
      fallbackName?: string
      fallbackMode?: UnsignedClusterMode
    }
  >()

  for (const [agentID, config] of Object.entries(agents)) {
    const parsedID = parseAgentID(agentID)
    if (!parsedID || !config || config.disable === true) continue
    const parsedPrompt = readMarker(config.prompt)
    if (!parsedPrompt.marker || parsedPrompt.marker.clusterID !== parsedID.clusterID) continue
    if (parsedPrompt.marker.kind !== parsedID.kind) continue
    if (parsedID.kind === "member" && parsedPrompt.marker.memberID !== parsedID.memberID) continue

    const group = groups.get(parsedID.clusterID) ?? { agentIDs: [], members: [] }
    group.agentIDs.push(agentID)
    group.fallbackName ??= parsedPrompt.marker?.clusterName
    group.fallbackMode ??= parsedPrompt.marker?.mode
    if (parsedID.kind === "manager") {
      group.manager = { config, marker: parsedPrompt.marker }
    } else {
      group.members.push({
        config,
        marker: parsedPrompt.marker,
        prompt: parsedPrompt.prompt,
        memberID: parsedPrompt.marker?.memberID ?? parsedID.memberID ?? "member",
      })
    }
    groups.set(parsedID.clusterID, group)
  }

  return Array.from(groups.entries())
    .map(([clusterID, group]): SavedUnsignedCluster | undefined => {
      if (group.members.length === 0) return undefined
      const managerMarker = group.manager?.marker
      const firstMarker = group.members.find((member) => member.marker)?.marker
      const name =
        managerMarker?.clusterName ??
        firstMarker?.clusterName ??
        group.fallbackName ??
        configuredName(group.manager?.config) ??
        `Agent 集群 ${clusterID.slice(0, 6)}`
      const mode = managerMarker?.mode ?? firstMarker?.mode ?? group.fallbackMode ?? "dispatch"
      const members = group.members
        .sort((a, b) => (a.marker?.order ?? Number.MAX_SAFE_INTEGER) - (b.marker?.order ?? Number.MAX_SAFE_INTEGER))
        .map(
          (member, index): UnsignedClusterMember => ({
            id: member.memberID,
            name: member.marker?.memberName ?? configuredName(member.config) ?? `成员 ${index + 1}`,
            role:
              member.marker?.role ??
              (typeof member.config.description === "string" ? member.config.description : "集群成员"),
            model: configuredModel(member.config),
            prompt: member.prompt,
          }),
        )

      return {
        draft: {
          id: clusterID,
          name,
          mode,
          manager: {
            enabled: !!group.manager,
            model: configuredModel(group.manager?.config),
            prompt: managerMarker?.managerPrompt ?? "",
          },
          members,
        },
        agentIDs: group.agentIDs,
      }
    })
    .filter((cluster): cluster is SavedUnsignedCluster => !!cluster)
    .sort((a, b) => a.draft.name.localeCompare(b.draft.name, "zh-CN"))
}
