import type {
  UnsignedProjectQuota,
  UnsignedQuotaLimit,
  UnsignedTokenMutationInput,
  UnsignedTokenSummary,
} from "@/context/platform"

export type UnsignedQuotaDraft = {
  day: string
  week: string
  month: string
}

export type UnsignedProjectQuotaDraft = UnsignedQuotaDraft & {
  projectID: string
  projectName: string
}

export type UnsignedTokenDraft = UnsignedQuotaDraft & {
  name: string
  enabled: boolean
  expiresAt: string
  projects: UnsignedProjectQuotaDraft[]
}

const quotaText = (quota?: UnsignedQuotaLimit) =>
  quota?.limitUSD === null || quota?.limitUSD === undefined ? "" : String(quota.limitUSD)

export function unsignedTokenDraft(token?: UnsignedTokenSummary): UnsignedTokenDraft {
  return {
    name: token?.name ?? "",
    enabled: token?.enabled ?? true,
    expiresAt: token?.expiresAt?.slice(0, 10) ?? "",
    day: quotaText(token?.day),
    week: quotaText(token?.week),
    month: quotaText(token?.month),
    projects:
      token?.projects.map((project) => ({
        projectID: project.projectID,
        projectName: project.projectName,
        day: quotaText(project.day),
        week: quotaText(project.week),
        month: quotaText(project.month),
      })) ?? [],
  }
}

export function upsertUnsignedProjectQuotaDraft(
  projects: UnsignedProjectQuotaDraft[],
  project: { projectID: string; projectName: string },
) {
  if (projects.some((item) => item.projectID === project.projectID)) return projects
  return [...projects, { ...project, day: "", week: "", month: "" }]
}

function quotaFromDraft(value: string, label: string): UnsignedQuotaLimit | string {
  const normalized = value.trim()
  if (!normalized) return { limitUSD: null }
  const limitUSD = Number(normalized)
  if (!Number.isFinite(limitUSD) || limitUSD < 0) return `${label}必须是大于或等于 0 的数字，留空表示不限。`
  return { limitUSD }
}

function projectQuotaFromDraft(project: UnsignedProjectQuotaDraft): UnsignedProjectQuota | string {
  const day = quotaFromDraft(project.day, `${project.projectName}的每日额度`)
  if (typeof day === "string") return day
  const week = quotaFromDraft(project.week, `${project.projectName}的每周额度`)
  if (typeof week === "string") return week
  const month = quotaFromDraft(project.month, `${project.projectName}的每月额度`)
  if (typeof month === "string") return month
  return {
    projectID: project.projectID,
    projectName: project.projectName.trim(),
    day,
    week,
    month,
  }
}

export function unsignedTokenMutation(draft: UnsignedTokenDraft): {
  input?: UnsignedTokenMutationInput
  error?: string
} {
  const name = draft.name.trim()
  if (!name) return { error: "请输入密钥名称。" }
  if (name.length > 50) return { error: "密钥名称不能超过 50 个字符。" }

  const day = quotaFromDraft(draft.day, "每日额度")
  if (typeof day === "string") return { error: day }
  const week = quotaFromDraft(draft.week, "每周额度")
  if (typeof week === "string") return { error: week }
  const month = quotaFromDraft(draft.month, "每月额度")
  if (typeof month === "string") return { error: month }

  const seen = new Set<string>()
  const projects: UnsignedProjectQuota[] = []
  for (const project of draft.projects) {
    if (!project.projectID || !project.projectName.trim()) return { error: "项目额度缺少项目标识或名称。" }
    if (seen.has(project.projectID)) return { error: `项目“${project.projectName}”的额度重复。` }
    seen.add(project.projectID)
    const quota = projectQuotaFromDraft(project)
    if (typeof quota === "string") return { error: quota }
    projects.push(quota)
  }

  let expiresAt: string | null = null
  if (draft.expiresAt.trim()) {
    const value = draft.expiresAt.trim()
    const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/)
    if (!match) return { error: "到期日期无效。" }
    const expires = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 23, 59, 59, 999))
    if (
      expires.getUTCFullYear() !== Number(match[1]) ||
      expires.getUTCMonth() + 1 !== Number(match[2]) ||
      expires.getUTCDate() !== Number(match[3])
    ) {
      return { error: "到期日期无效。" }
    }
    expiresAt = expires.toISOString()
  }

  return {
    input: {
      name,
      enabled: draft.enabled,
      expiresAt,
      day,
      week,
      month,
      projects,
    },
  }
}

export function formatUnsignedQuota(quota: UnsignedQuotaLimit) {
  if (quota.limitUSD === null) return "不限"
  return `$${new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(quota.limitUSD)}`
}

export function unsignedQuotaUsageRatio(quota: UnsignedQuotaLimit) {
  if (quota.limitUSD === null || quota.limitUSD <= 0 || quota.usedUSD === undefined) return undefined
  return Math.min(1, Math.max(0, quota.usedUSD / quota.limitUSD))
}
