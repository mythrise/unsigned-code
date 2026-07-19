import { describe, expect, test } from "bun:test"
import {
  createUnsignedBlankClusterDraft,
  createUnsignedClusterMember,
  createUnsignedTemplateClusterDraft,
  disableUnsignedClusterAgents,
  mergeUnsignedClusterAgents,
  normalizeUnsignedClusterDraft,
  parseUnsignedClusters,
  removeUnsignedClusterMember,
  serializeUnsignedCluster,
  UNSIGNED_QUICK_CLUSTER_TEMPLATES,
  unsignedQuickClusterID,
  unsignedManagerAgentID,
  unsignedManagerDisplayName,
  unsignedMemberAgentID,
  unsignedMemberDisplayName,
  validateUnsignedClusterDraft,
  type UnsignedClusterDraft,
} from "./unsigned-agent-cluster"

const draft = (overrides: Partial<UnsignedClusterDraft> = {}): UnsignedClusterDraft => ({
  id: "cluster1",
  name: "开发小队",
  mode: "sequential",
  manager: {
    enabled: true,
    model: "unsigned/gpt-5.6-sol",
    prompt: "发现冲突时先说明取舍。",
  },
  members: [
    {
      id: "planner1",
      name: "Planner",
      role: "拆解需求与验收标准",
      model: "unsigned/gpt-5.5",
      prompt: "先列约束，再给执行计划。",
    },
    {
      id: "builder1",
      name: "Builder",
      role: "实现并自测",
      model: "unsigned/gpt-5.6-terra",
      prompt: "遵循现有代码风格。",
    },
  ],
  ...overrides,
})

describe("unsigned Agent cluster config", () => {
  test("exposes four deterministic session shortcuts", () => {
    expect(UNSIGNED_QUICK_CLUSTER_TEMPLATES.map((item) => item.name)).toEqual([
      "代码审查",
      "方案设计",
      "创新发散",
      "代码完成",
    ])
    expect(unsignedQuickClusterID("agency-code-review")).toBe("quickagencycodereview")

    const quick = createUnsignedTemplateClusterDraft(
      UNSIGNED_QUICK_CLUSTER_TEMPLATES[0],
      ["unsigned/gpt-5.6-sol", "unsigned/gpt-5.5"],
      { id: unsignedQuickClusterID(UNSIGNED_QUICK_CLUSTER_TEMPLATES[0].id) },
    )
    expect(quick.id).toBe("quickagencycodereview")
    expect(quick.manager.enabled).toBe(true)
    expect(quick.members).toHaveLength(4)
    expect(quick.members.map((member) => member.model)).toEqual([
      "unsigned/gpt-5.6-sol",
      "unsigned/gpt-5.5",
      "unsigned/gpt-5.6-sol",
      "unsigned/gpt-5.5",
    ])
  })

  test("normalizes and validates dialog drafts before persistence", () => {
    const source = draft({
      name: "  发布小队  ",
      manager: { enabled: true, model: "unsigned/gpt-5.6-sol", prompt: "  先复核  " },
      members: [{ ...draft().members[0], name: "  Reviewer  ", role: "  审查  ", prompt: "  找阻断项  " }],
    })
    const normalized = normalizeUnsignedClusterDraft(source)

    expect(validateUnsignedClusterDraft(normalized)).toBeUndefined()
    expect(normalized.name).toBe("发布小队")
    expect(normalized.manager.prompt).toBe("先复核")
    expect(normalized.members[0]).toMatchObject({ name: "Reviewer", role: "审查", prompt: "找阻断项" })
    expect(
      validateUnsignedClusterDraft({
        ...normalized,
        members: [normalized.members[0], { ...normalized.members[0], id: "duplicate" }],
      }),
    ).toContain("重复")
  })

  test("serializes a primary manager and model-specific subagents", () => {
    const result = serializeUnsignedCluster(draft())
    const manager = result[unsignedManagerAgentID("cluster1")]
    const plannerID = unsignedMemberAgentID("cluster1", "planner1")
    const source = draft()
    const plannerName = unsignedMemberDisplayName(source, source.members[0])
    const builderName = unsignedMemberDisplayName(source, source.members[1])

    expect(manager?.mode).toBe("primary")
    expect(manager?.name).toBe(unsignedManagerDisplayName(source))
    expect(manager?.model).toBe("unsigned/gpt-5.6-sol")
    expect(manager?.prompt).toContain("严格按清单顺序")
    expect(manager?.prompt).toContain(`\`${plannerName}\``)
    expect(manager?.prompt).not.toContain(`\`${plannerID}\``)
    expect(manager?.permission).toEqual({
      task: { "*": "deny", [plannerName]: "allow", [builderName]: "allow" },
    })
    expect(result[plannerID]).toMatchObject({
      name: plannerName,
      mode: "subagent",
      model: "unsigned/gpt-5.5",
      permission: { task: "deny" },
    })
  })

  test("round-trips names, roles, prompts, models, ordering and manager settings", () => {
    const source = draft({ mode: "parallel" })
    const parsed = parseUnsignedClusters(serializeUnsignedCluster(source))

    expect(parsed).toHaveLength(1)
    expect(parsed[0]?.draft).toEqual(source)
  })

  test("adds and removes arbitrary members without creating duplicate defaults", () => {
    const models = ["unsigned/gpt-5.6-sol", "unsigned/gpt-5.5", "unsigned/gpt-5.6-terra"]
    const first = createUnsignedBlankClusterDraft(models[0])
    const second = createUnsignedClusterMember(first.members, models)
    const third = createUnsignedClusterMember([...first.members, second], models)
    const afterDelete = removeUnsignedClusterMember([...first.members, second, third], second.id)
    const replacement = createUnsignedClusterMember(afterDelete, models)

    expect(afterDelete.map((member) => member.name)).toEqual(["成员 1", "成员 3"])
    expect(replacement.name).toBe("成员 2")
    expect(replacement.model).toBe("unsigned/gpt-5.6-terra")
    expect(new Set([...afterDelete, replacement].map((member) => member.name)).size).toBe(3)
    expect(removeUnsignedClusterMember([replacement], replacement.id)).toEqual([])
  })

  test("preserves edited member roles, models and prompts through save and runtime parsing", () => {
    const source = draft()
    const original = serializeUnsignedCluster(source)
    const replacement = {
      ...createUnsignedClusterMember(source.members.slice(0, 1), ["unsigned/gpt-5.6-terra"]),
      name: "Release Mentor",
      role: "负责发布风险评估与最终验收",
      model: "unsigned/gpt-5.6-terra",
      prompt: "逐项核对验收标准，发现阻断项时给出证据和回滚方案。",
    }
    const edited = normalizeUnsignedClusterDraft({
      ...source,
      mode: "dispatch",
      members: [{ ...source.members[0], role: "负责需求拆解和边界确认" }, replacement],
    })
    const merged = mergeUnsignedClusterAgents(original, edited)
    const parsed = parseUnsignedClusters(merged)[0]?.draft
    const runtime = merged[unsignedMemberAgentID(edited.id, replacement.id)]
    const manager = merged[unsignedManagerAgentID(edited.id)]

    expect(parsed).toEqual(edited)
    expect(runtime).toMatchObject({
      description: replacement.role,
      model: replacement.model,
      mode: "subagent",
      disable: false,
    })
    expect(runtime?.prompt).toContain(replacement.prompt)
    expect(manager?.permission).toMatchObject({
      task: {
        [unsignedMemberDisplayName(edited, replacement)]: "allow",
        [unsignedMemberDisplayName(source, source.members[1])]: "deny",
      },
    })
    expect(merged[unsignedMemberAgentID(source.id, source.members[1].id)]?.disable).toBe(true)
  })

  test("supports clusters without a manager", () => {
    const source = draft({ manager: { enabled: false, model: "", prompt: "" } })
    const agents = serializeUnsignedCluster(source)

    expect(agents[unsignedManagerAgentID(source.id)]).toBeUndefined()
    expect(parseUnsignedClusters(agents)[0]?.draft).toEqual(source)
  })

  test("merges without replacing unrelated agents and disables removed members", () => {
    const source = draft()
    const initial = {
      personal: { mode: "primary" as const, prompt: "keep me" },
      ...serializeUnsignedCluster(source),
    }
    const nextDraft = { ...source, members: source.members.slice(0, 1) }
    const merged = mergeUnsignedClusterAgents(initial, nextDraft)

    expect(merged.personal).toEqual(initial.personal)
    expect(merged[unsignedMemberAgentID(source.id, "builder1")]?.disable).toBe(true)
    expect(merged[unsignedMemberAgentID(source.id, "planner1")]?.disable).toBe(false)
    expect(merged[unsignedManagerAgentID(source.id)]?.permission).toMatchObject({
      task: {
        [unsignedMemberDisplayName(source, source.members[1])]: "deny",
        [unsignedMemberDisplayName(source, source.members[0])]: "allow",
      },
    })
    expect(parseUnsignedClusters(merged)[0]?.draft.members.map((member) => member.name)).toEqual(["Planner"])
  })

  test("uses readable unique display names without glob metacharacters", () => {
    const source = draft({ name: "Review * [prod]" })
    const first = unsignedMemberDisplayName(source, { ...source.members[0], name: "Security?" })
    const second = unsignedMemberDisplayName(source, { ...source.members[1], name: "Security?" })

    expect(first).toContain("Review - -prod-")
    expect(first).toContain("Security-")
    expect(first).not.toMatch(/[\\*?![\]{}()]/)
    expect(first).not.toBe(second)
  })

  test("deleting disables only agents in the selected cluster", () => {
    const other = draft({ id: "cluster2", name: "研究小队" })
    const initial = {
      personal: { mode: "primary" as const },
      ...serializeUnsignedCluster(draft()),
      ...serializeUnsignedCluster(other),
    }
    const deleted = disableUnsignedClusterAgents(initial, "cluster1")

    expect(deleted.personal).toEqual(initial.personal)
    expect(deleted[unsignedManagerAgentID("cluster1")]?.disable).toBe(true)
    expect(deleted[unsignedManagerAgentID("cluster2")]?.disable).toBe(false)
    expect(parseUnsignedClusters(deleted).map((cluster) => cluster.draft.id)).toEqual(["cluster2"])
  })

  test("does not claim user agents that only resemble reserved cluster IDs", () => {
    const collision = unsignedMemberAgentID("cluster1", "personal1")
    const initial = {
      [collision]: {
        name: "Personal reviewer",
        mode: "subagent" as const,
        prompt: "This is a user-authored agent without an unsigned marker.",
      },
      ...serializeUnsignedCluster(draft()),
    }

    const merged = mergeUnsignedClusterAgents(initial, draft({ members: draft().members.slice(0, 1) }))
    const deleted = disableUnsignedClusterAgents(initial, "cluster1")

    expect(merged[collision]).toEqual(initial[collision])
    expect(deleted[collision]).toEqual(initial[collision])
    expect(parseUnsignedClusters({ [collision]: initial[collision] })).toEqual([])
  })

  test("refuses to overwrite exact generated IDs without a valid ownership marker", () => {
    const managerCollision = unsignedManagerAgentID("cluster1")
    const memberCollision = unsignedMemberAgentID("cluster1", "planner1")
    const initial = {
      [managerCollision]: {
        name: "Personal manager",
        mode: "primary" as const,
        prompt: "This user-authored Agent intentionally has no unsigned marker.",
      },
      [memberCollision]: {
        name: "Personal planner",
        mode: "subagent" as const,
        prompt: "This user-authored Agent intentionally has no unsigned marker.",
      },
    }

    expect(() => mergeUnsignedClusterAgents(initial, draft())).toThrow(
      `Agent ID 冲突：${managerCollision}、${memberCollision}已存在且不属于当前集群，未保存任何更改。`,
    )
    expect(initial[managerCollision]?.name).toBe("Personal manager")
    expect(initial[memberCollision]?.name).toBe("Personal planner")
  })
})
