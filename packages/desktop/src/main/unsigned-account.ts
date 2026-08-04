import type { ServerReadyData } from "../preload/types"
import type {
  UnsignedAccountState,
  UnsignedProjectQuota,
  UnsignedQuotaLimit,
  UnsignedTokenMutationInput,
  UnsignedTokenSummary,
} from "../shared/unsigned-account"

export const UNSIGNED_ACCOUNT_ORIGIN = "https://newapi.54-249-214-114.sslip.io"

type JsonRecord = Record<string, unknown>
type FetchLike = (input: string, init?: RequestInit) => Promise<Response>

type ControllerOptions = {
  fetchAccount: FetchLike
  syncProviderAuth: (key: string | null) => Promise<void>
  timeoutMs?: number
}

type RawLimit = {
  id: number
  tokenID: number
  projectID: string
  projectName: string
  day: number | null
  week: number | null
  month: number | null
}

type BootstrapAccount = {
  bootstrap: JsonRecord
  rawInternal: JsonRecord
}

class AccountRequestError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

const emptyState = (): UnsignedAccountState => ({ status: "signed-out", externalTokens: [] })

export class UnsignedAccountController {
  #state: UnsignedAccountState = emptyState()
  #authenticating: Promise<BootstrapAccount> | undefined
  #bootstrapping: Promise<UnsignedAccountState> | undefined
  #refreshing: Promise<UnsignedAccountState> | undefined
  #fetch: FetchLike
  #syncProviderAuth: (key: string | null) => Promise<void>
  #timeoutMs: number

  constructor(options: ControllerOptions) {
    this.#fetch = options.fetchAccount
    this.#syncProviderAuth = options.syncProviderAuth
    this.#timeoutMs = options.timeoutMs ?? 12_000
  }

  state() {
    return structuredClone(this.#state)
  }

  bootstrap(): Promise<UnsignedAccountState> {
    if (this.#bootstrapping) return this.#bootstrapping
    this.#bootstrapping = this.#bootstrap().finally(() => {
      this.#bootstrapping = undefined
    })
    return this.#bootstrapping
  }

  refresh(): Promise<UnsignedAccountState> {
    if (this.#refreshing) return this.#refreshing
    this.#refreshing = this.#refresh().finally(() => {
      this.#refreshing = undefined
    })
    return this.#refreshing
  }

  async create(input: UnsignedTokenMutationInput) {
    input = validatedMutation(input)
    const payload = await this.#request("/api/desktop/tokens", {
      method: "POST",
      body: JSON.stringify({
        name: normalizedName(input.name, "外用密钥"),
        unlimited_quota: true,
        expired_time: toUnixSeconds(input.expiresAt),
      }),
    })
    const token = findTokenPayload(payload)
    const id = numberField(token, "id")
    if (!id) throw new Error("服务器未返回新密钥 ID")
    await this.#replaceLimits(id, input)
    if (!input.enabled) {
      await this.#request(`/api/desktop/tokens/${id}`, {
        method: "PUT",
        body: JSON.stringify({ name: normalizedName(input.name, "外用密钥"), status: 2 }),
      })
    }
    return this.refresh()
  }

  async update(id: number, input: UnsignedTokenMutationInput) {
    input = validatedMutation(input)
    const token = await this.#requireToken(id)

    if (!token.internal) {
      await this.#request(`/api/desktop/tokens/${id}`, {
        method: "PUT",
        body: JSON.stringify({
          name: normalizedName(input.name, token.name),
          status: input.enabled ? 1 : 2,
          expired_time: toUnixSeconds(input.expiresAt),
        }),
      })
    }

    await this.#replaceLimits(id, input)
    return this.refresh()
  }

  async delete(id: number) {
    const token = await this.#requireToken(id)
    if (token.internal) throw new Error("unassigned code 内置密钥受保护，不能删除")
    await this.#request(`/api/desktop/tokens/${id}`, { method: "DELETE" })
    return this.refresh()
  }

  async reveal(id: number) {
    const token = await this.#requireToken(id)
    if (token.internal) throw new Error("unassigned code 内置密钥不允许显示或导出")
    const payload = await this.#request(`/api/desktop/tokens/${id}/key`, { method: "POST" })
    const data = unwrap(payload)
    const key = stringField(data, "key") || stringField(payload, "key")
    if (!key) throw new Error("服务器未返回 API Key")
    return key
  }

  async #refresh() {
    try {
      const { bootstrap, rawInternal } = await this.#authenticate()

      const listPayload = await this.#request("/api/desktop/tokens?p=1&size=100")
      const rawTokens = arrayPayload(listPayload)
      if (rawInternal && !rawTokens.some((item) => numberField(item, "id") === numberField(rawInternal, "id"))) {
        rawTokens.unshift(rawInternal)
      }

      const summaries = await Promise.all(rawTokens.map((token) => this.#tokenSummary(token)))
      const internalToken = summaries.find((token) => token.internal)
      if (!internalToken) throw new Error("账户未返回受保护的内置密钥")
      const user = parseUser(bootstrap)

      this.#state = {
        status: "ready",
        user,
        internalToken,
        externalTokens: summaries.filter((token) => !token.internal),
      }
    } catch (error) {
      await this.#applyFailure(error)
    }
    return this.state()
  }

  async #bootstrap() {
    try {
      const { bootstrap, rawInternal } = await this.#authenticate()
      const user = parseUser(bootstrap)
      const keepExternalTokens = this.#state.status === "ready" && this.#state.user?.id === user?.id
      this.#state = {
        status: "ready",
        user,
        internalToken: bootstrapTokenSummary(rawInternal),
        externalTokens: keepExternalTokens ? this.#state.externalTokens : [],
      }
    } catch (error) {
      await this.#applyFailure(error)
    }
    return this.state()
  }

  #authenticate() {
    if (this.#authenticating) return this.#authenticating
    this.#authenticating = (async () => {
      const bootstrapPayload = await this.#request("/api/desktop/bootstrap", {
        method: "POST",
        body: JSON.stringify({}),
      })
      const bootstrap = unwrap(bootstrapPayload)
      const rawInternal = recordField(bootstrap, "token")
      const internalKey = stringField(rawInternal, "key")
      if (!rawInternal || !internalKey) throw new Error("服务器未返回 unassigned code 内置密钥")
      await this.#syncProviderAuth(internalKey)
      return { bootstrap, rawInternal }
    })().finally(() => {
      this.#authenticating = undefined
    })
    return this.#authenticating
  }

  async #applyFailure(error: unknown) {
    if (error instanceof AccountRequestError && (error.status === 401 || error.status === 403)) {
      await this.#syncProviderAuth(null).catch(() => undefined)
      this.#state = {
        status: "signed-out",
        externalTokens: [],
        message: "请先登录 unassigned 账户，登录后桌面端会自动选择内置密钥。",
      }
      return
    }

    this.#state = {
      ...this.#state,
      status: "unavailable",
      message: unavailableMessage(error),
    }
  }

  async #tokenSummary(raw: JsonRecord): Promise<UnsignedTokenSummary> {
    const id = numberField(raw, "id")
    if (!id) throw new Error("密钥列表中存在无效 ID")
    const limits = await this.#limits(id)
    const global = limits.find((limit) => isGlobalProject(limit.projectID))
    const globalUsage = global ? await this.#usage(global.id) : undefined
    const projects = await Promise.all(
      limits
        .filter((limit) => !isGlobalProject(limit.projectID))
        .map(async (limit) => limitToProject(limit, await this.#usage(limit.id))),
    )
    const purpose = stringField(raw, "purpose")
    const internal = purpose === "desktop_internal" || booleanField(raw, "internal")

    return {
      id,
      name: stringField(raw, "name") || (internal ? "unassigned code 内置密钥" : `API Key ${id}`),
      keyMask:
        stringField(raw, "masked_key") || stringField(raw, "key_mask") || stringField(raw, "key_prefix") || "sk-••••",
      enabled: booleanField(raw, "enabled") || numberField(raw, "status") === 1,
      internal,
      createdAt: timeField(raw, "created_at", "created_time"),
      expiresAt: expiryField(raw),
      day: quota(global?.day, globalUsage?.day),
      week: quota(global?.week, globalUsage?.week),
      month: quota(global?.month, globalUsage?.month),
      projects,
    }
  }

  async #limits(tokenID: number): Promise<RawLimit[]> {
    const payload = await this.#request(`/api/desktop/token-limits?token_id=${tokenID}`)
    return arrayPayload(payload)
      .map(parseLimit)
      .filter((limit): limit is RawLimit => !!limit)
  }

  async #usage(limitID: number) {
    try {
      const payload = await this.#request(`/api/desktop/token-limits/${limitID}/usage`)
      const data = unwrap(payload)
      const periods = Array.isArray(data.periods) ? data.periods.filter(isRecord) : []
      const period = (name: string) =>
        recordField(data, name) ?? periods.find((item) => stringField(item, "period") === name)
      return {
        day: parseUsage(period("day")),
        week: parseUsage(period("week")),
        month: parseUsage(period("month")),
      }
    } catch {
      return undefined
    }
  }

  async #replaceLimits(tokenID: number, input: UnsignedTokenMutationInput) {
    const existing = await this.#limits(tokenID)
    const desired = [
      {
        projectID: "default",
        projectName: "所有项目",
        day: input.day,
        week: input.week,
        month: input.month,
      },
      ...input.projects,
    ]
    const desiredIDs = new Set(desired.map((item) => normalizedProjectID(item.projectID)))

    for (const item of desired) {
      const projectID = normalizedProjectID(item.projectID)
      const enabled = hasLimit(item)
      const current = existing.find((limit) => normalizedProjectID(limit.projectID) === projectID)
      if (!enabled) {
        if (current) await this.#request(`/api/desktop/token-limits/${current.id}`, { method: "DELETE" })
        continue
      }
      await this.#request("/api/desktop/token-limits", {
        method: "PUT",
        body: JSON.stringify({
          token_id: tokenID,
          project_id: projectID,
          project_name: normalizedName(item.projectName, projectID),
          daily_limit_usd: item.day.limitUSD,
          weekly_limit_usd: item.week.limitUSD,
          monthly_limit_usd: item.month.limitUSD,
          timezone: resolvedTimeZone(),
          enabled: true,
        }),
      })
    }

    for (const item of existing) {
      if (desiredIDs.has(normalizedProjectID(item.projectID))) continue
      await this.#request(`/api/desktop/token-limits/${item.id}`, { method: "DELETE" })
    }
  }

  #findToken(id: number) {
    if (this.#state.internalToken?.id === id) return this.#state.internalToken
    return this.#state.externalTokens.find((token) => token.id === id)
  }

  async #requireToken(id: number) {
    const current = this.#findToken(id)
    if (current) return current
    await this.refresh()
    const token = this.#findToken(id)
    if (!token) throw new Error("找不到要管理的 API Key")
    return token
  }

  async #request(path: string, init: RequestInit = {}): Promise<JsonRecord> {
    const headers = new Headers(init.headers)
    headers.set("accept", "application/json")
    if (init.body) headers.set("content-type", "application/json")
    const response = await this.#fetch(new URL(path, UNSIGNED_ACCOUNT_ORIGIN).href, {
      ...init,
      headers,
      credentials: "include",
      signal: init.signal ?? AbortSignal.timeout(this.#timeoutMs),
    })
    const payload = await response.json().catch(() => ({}))
    const record = isRecord(payload) ? payload : {}
    if (!response.ok || record.success === false) {
      throw new AccountRequestError(
        response.status,
        errorMessage(record) || `unassigned 账户请求失败 (${response.status})`,
      )
    }
    return record
  }
}

function bootstrapTokenSummary(raw: JsonRecord): UnsignedTokenSummary {
  const id = numberField(raw, "id")
  if (!id) throw new Error("服务器返回的 unassigned code 内置密钥缺少有效 ID")
  return {
    id,
    name: stringField(raw, "name") || "unassigned code 内置密钥",
    keyMask:
      stringField(raw, "masked_key") || stringField(raw, "key_mask") || stringField(raw, "key_prefix") || "sk-••••",
    enabled: !Object.hasOwn(raw, "status") || booleanField(raw, "enabled") || numberField(raw, "status") === 1,
    internal: true,
    createdAt: timeField(raw, "created_at", "created_time"),
    expiresAt: expiryField(raw),
    day: { limitUSD: null },
    week: { limitUSD: null },
    month: { limitUSD: null },
    projects: [],
  }
}

function unavailableMessage(error: unknown) {
  const detail = error instanceof Error ? error.message : String(error)
  if (/timeout|timed out|err_timed_out|fetch failed|network|socket|connect/i.test(detail)) {
    return "无法连接 unassigned 中转站。请检查网络，或设置本机梯子的 HTTP 转发端口后重试。"
  }
  return detail
}

export async function syncLocalUnsignedAuth(ready: ServerReadyData, key: string | null, fetcher: FetchLike = fetch) {
  const headers = new Headers({ accept: "application/json" })
  if (ready.username && ready.password) {
    headers.set("authorization", `Basic ${Buffer.from(`${ready.username}:${ready.password}`).toString("base64")}`)
  }
  if (key) headers.set("content-type", "application/json")
  const response = await fetcher(new URL("/auth/unsigned", ready.url).href, {
    method: key ? "PUT" : "DELETE",
    headers,
    body: key ? JSON.stringify({ type: "api", key }) : undefined,
    signal: AbortSignal.timeout(5_000),
  })
  if (!response.ok) throw new Error(`无法同步 unassigned 内置密钥 (${response.status})`)
  const disposed = await fetcher(new URL("/global/dispose", ready.url).href, {
    method: "POST",
    headers,
    signal: AbortSignal.timeout(5_000),
  })
  if (!disposed.ok) throw new Error(`unassigned 认证已更新，但无法刷新本地模型运行时 (${disposed.status})`)
}

function unwrap(payload: JsonRecord): JsonRecord {
  const data = payload.data
  return isRecord(data) ? data : payload
}

function arrayPayload(payload: JsonRecord): JsonRecord[] {
  const data = payload.data
  if (Array.isArray(data)) return data.filter(isRecord)
  if (isRecord(data)) {
    for (const key of ["items", "tokens", "data"]) {
      const value = data[key]
      if (Array.isArray(value)) return value.filter(isRecord)
    }
  }
  for (const key of ["items", "tokens"]) {
    const value = payload[key]
    if (Array.isArray(value)) return value.filter(isRecord)
  }
  return []
}

function findTokenPayload(payload: JsonRecord) {
  const data = unwrap(payload)
  return recordField(data, "token") ?? data
}

function parseUser(data: JsonRecord): UnsignedAccountState["user"] {
  const raw = recordField(data, "user")
  const id = numberField(raw, "id") || numberField(data, "user_id")
  if (!id) throw new Error("服务器未返回登录用户")
  return {
    id,
    username: stringField(raw, "username") || `user-${id}`,
    ...(stringField(raw, "display_name") || stringField(raw, "displayName")
      ? { displayName: stringField(raw, "display_name") || stringField(raw, "displayName") }
      : {}),
  }
}

function parseLimit(value: JsonRecord): RawLimit | undefined {
  if (Object.hasOwn(value, "enabled") && !booleanField(value, "enabled")) return
  const id = numberField(value, "id")
  const tokenID = numberField(value, "token_id")
  const projectID = stringField(value, "project_id")
  if (!id || !tokenID || !projectID) return
  return {
    id,
    tokenID,
    projectID,
    projectName: stringField(value, "project_name") || projectID,
    day: nullableNumberField(value, "daily_limit_usd"),
    week: nullableNumberField(value, "weekly_limit_usd"),
    month: nullableNumberField(value, "monthly_limit_usd"),
  }
}

function parseUsage(value: JsonRecord | undefined) {
  if (!value) return
  return {
    usedUSD: numberField(value, "used_usd"),
    resetAt: stringField(value, "period_end") || stringField(value, "reset_at") || undefined,
  }
}

function limitToProject(
  limit: RawLimit,
  usage:
    | {
        day?: ReturnType<typeof parseUsage>
        week?: ReturnType<typeof parseUsage>
        month?: ReturnType<typeof parseUsage>
      }
    | undefined,
): UnsignedProjectQuota {
  return {
    projectID: limit.projectID,
    projectName: limit.projectName,
    day: quota(limit.day, usage?.day),
    week: quota(limit.week, usage?.week),
    month: quota(limit.month, usage?.month),
  }
}

function quota(limit: number | null | undefined, usage?: { usedUSD?: number; resetAt?: string }): UnsignedQuotaLimit {
  return {
    limitUSD: limit === null || limit === undefined ? null : Math.max(0, limit),
    ...(usage?.usedUSD !== undefined ? { usedUSD: usage.usedUSD } : {}),
    ...(usage?.resetAt ? { resetAt: usage.resetAt } : {}),
  }
}

function hasLimit(value: Pick<UnsignedProjectQuota, "day" | "week" | "month">) {
  return [value.day.limitUSD, value.week.limitUSD, value.month.limitUSD].some(
    (limit) => typeof limit === "number" && limit >= 0,
  )
}

function isGlobalProject(value: string) {
  return ["default", "global", "*", "__global__"].includes(value.toLowerCase())
}

function normalizedProjectID(value: string) {
  const trimmed = value.trim()
  return isGlobalProject(trimmed || "default") ? "default" : trimmed
}

function normalizedName(value: string, fallback: string) {
  return value.trim() || fallback
}

function resolvedTimeZone() {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Shanghai"
}

function validatedMutation(input: UnsignedTokenMutationInput): UnsignedTokenMutationInput {
  const name = input.name.trim()
  if (!name || name.length > 50) throw new Error("API Key 名称必须为 1–50 个字符")
  if (input.expiresAt && !validExpiry(input.expiresAt)) throw new Error("过期时间无效")
  const normalizeQuota = (value: UnsignedQuotaLimit): UnsignedQuotaLimit => {
    const limit = value.limitUSD
    if (limit !== null && (!Number.isFinite(limit) || limit < 0)) throw new Error("限额必须是非负数")
    return { limitUSD: limit === null ? null : limit }
  }
  const projects = input.projects.map((project) => {
    const projectID = normalizedProjectID(project.projectID)
    if (projectID.length > 128) throw new Error("项目 ID 过长")
    if (!/^[A-Za-z0-9._:-]+$/.test(projectID)) throw new Error("项目 ID 包含不支持的字符")
    return {
      projectID,
      projectName: project.projectName.trim().slice(0, 100) || projectID,
      day: normalizeQuota(project.day),
      week: normalizeQuota(project.week),
      month: normalizeQuota(project.month),
    }
  })
  const projectIDs = new Set<string>()
  for (const project of projects) {
    if (isGlobalProject(project.projectID)) throw new Error("项目限额不能使用全局保留 ID")
    if (projectIDs.has(project.projectID)) throw new Error("项目限额重复")
    projectIDs.add(project.projectID)
  }
  return {
    name,
    enabled: input.enabled,
    expiresAt: input.expiresAt,
    day: normalizeQuota(input.day),
    week: normalizeQuota(input.week),
    month: normalizeQuota(input.month),
    projects,
  }
}

function toUnixSeconds(value: string | null) {
  if (!value) return -1
  if (!validExpiry(value)) return -1
  const timestamp = Date.parse(value)
  if (!Number.isFinite(timestamp)) return -1
  return Math.floor(timestamp / 1000)
}

function validExpiry(value: string) {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})(?:T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z)?$/)
  if (!match) return false
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return false
  return (
    date.getUTCFullYear() === Number(match[1]) &&
    date.getUTCMonth() + 1 === Number(match[2]) &&
    date.getUTCDate() === Number(match[3])
  )
}

function expiryField(value: JsonRecord) {
  const iso = stringField(value, "expires_at")
  if (iso) return iso
  const seconds = numberField(value, "expired_time")
  if (!seconds || seconds < 0) return null
  return new Date(seconds * 1000).toISOString()
}

function timeField(value: JsonRecord, ...keys: string[]) {
  for (const key of keys) {
    const raw = value[key]
    if (typeof raw === "string" && raw) return raw
    if (typeof raw === "number" && raw > 0) return new Date(raw * 1000).toISOString()
  }
  return undefined
}

function errorMessage(value: JsonRecord) {
  return stringField(value, "message") || stringField(value, "error")
}

function nullableNumberField(value: JsonRecord | undefined, key: string) {
  const raw = value?.[key]
  if (raw === null || raw === undefined || raw === "") return null
  const number = typeof raw === "number" ? raw : Number(raw)
  return Number.isFinite(number) && number >= 0 ? number : null
}

function numberField(value: JsonRecord | undefined, key: string) {
  const raw = value?.[key]
  if (typeof raw === "number" && Number.isFinite(raw)) return raw
  if (typeof raw === "string" && raw.trim() && Number.isFinite(Number(raw))) return Number(raw)
  return 0
}

function stringField(value: JsonRecord | undefined, key: string) {
  const raw = value?.[key]
  return typeof raw === "string" ? raw : ""
}

function booleanField(value: JsonRecord | undefined, key: string) {
  const raw = value?.[key]
  return raw === true || raw === 1 || raw === "1"
}

function recordField(value: JsonRecord | undefined, key: string) {
  const raw = value?.[key]
  return isRecord(raw) ? raw : undefined
}

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}
