import { chmod, lstat, mkdir, open, readFile, rename, unlink } from "node:fs/promises"
import { randomUUID } from "node:crypto"
import { homedir } from "node:os"
import { basename, dirname, join } from "node:path"

export type ApiSwitchTarget = "codex" | "claude"

export type ApiSwitchModel = {
  id: string
  name?: string
}

export type ApiSwitchInput = {
  baseURL: string
  apiKey: string
  models: ApiSwitchModel[]
}

export type ApiSwitchPreview = {
  target: ApiSwitchTarget
  path: string
  exists: boolean
  changed: boolean
  content: string
}

type FileState = {
  exists: boolean
  content: string
}

type PlannedWrite = {
  path: string
  content: string
  previous: FileState
}

const MAX_API_KEY_LENGTH = 512
const MAX_BASE_URL_LENGTH = 512
const MAX_MODELS = 500
const MAX_MODEL_NAME_LENGTH = 200
const MODEL_ID_PATTERN = /^[a-zA-Z0-9._:/-]{1,160}$/
const CONTROL_CHARACTER_PATTERN = /[\u0000-\u001f\u007f]/

const targetPath = (home: string, target: ApiSwitchTarget) =>
  target === "codex" ? join(home, ".codex", "config.toml") : join(home, ".claude", "settings.json")

const codexAuthPath = (home: string) => join(home, ".codex", "auth.json")
const codexCatalogPath = (home: string) => join(home, ".codex", "unassigned-model-catalog.json")

function isENOENT(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ENOENT"
}

function assertURL(value: string) {
  if (typeof value !== "string" || value.length > MAX_BASE_URL_LENGTH) throw new Error("API 地址无效")

  let url: URL
  try {
    url = new URL(value)
  } catch {
    throw new Error("API 地址无效")
  }

  const loopback = url.hostname === "localhost" || url.hostname === "127.0.0.1" || url.hostname === "::1" || url.hostname === "[::1]"
  const allowedProtocol = url.protocol === "https:" || (url.protocol === "http:" && loopback)
  if (!allowedProtocol || url.username || url.password || url.hash || url.search) {
    throw new Error("API 地址必须使用 HTTPS（本机地址可使用 HTTP）")
  }

  return url.href.replace(/\/+$/, "")
}

function assertText(value: string, message: string, maxLength: number) {
  if (value.length > maxLength || CONTROL_CHARACTER_PATTERN.test(value)) throw new Error(message)
}

function normalizeModel(model: ApiSwitchModel): ApiSwitchModel {
  if (!model || typeof model !== "object" || typeof model.id !== "string" || !MODEL_ID_PATTERN.test(model.id)) {
    throw new Error("模型 ID 包含非法字符")
  }
  if (typeof model.name !== "undefined" && typeof model.name !== "string") throw new Error("模型名称无效")
  if (typeof model.name === "string") assertText(model.name, "模型名称过长或包含控制字符", MAX_MODEL_NAME_LENGTH)
  return { id: model.id, ...(model.name === undefined ? {} : { name: model.name }) }
}

function normalizeInput(input: ApiSwitchInput): ApiSwitchInput {
  if (!input || typeof input !== "object") throw new Error("无效的 API 配置")
  if (typeof input.baseURL !== "string" || typeof input.apiKey !== "string" || !Array.isArray(input.models)) {
    throw new Error("API 配置缺少地址、密钥或模型")
  }

  const apiKey = input.apiKey.trim()
  if (!apiKey || apiKey.length > MAX_API_KEY_LENGTH || CONTROL_CHARACTER_PATTERN.test(apiKey)) {
    throw new Error("API Key 长度或格式无效")
  }
  if (input.models.length === 0 || input.models.length > MAX_MODELS) throw new Error("模型数量超出范围")

  const models = input.models.map(normalizeModel)
  if (new Set(models.map((model) => model.id)).size !== models.length) throw new Error("模型 ID 不能重复")

  return {
    baseURL: assertURL(input.baseURL),
    apiKey,
    models,
  }
}

function tomlString(value: string) {
  return JSON.stringify(value)
}

function codexContent(existing: string, input: ApiSwitchInput) {
  const provider = `[model_providers.unassigned]\nname = "unassigned"\nbase_url = ${tomlString(input.baseURL)}\nwire_api = "responses"\nrequires_openai_auth = true`
  const withoutManaged = existing
    .replace(/\n?# Managed by unassigned[\s\S]*?(?=\n\[|$)/g, "")
    .replace(/\n?\[model_providers\.unassigned\][\s\S]*?(?=\n\[|$)/g, "")
  const lines = withoutManaged.trim().split("\n")
  const existingFirstSection = lines.findIndex((line) => /^\s*\[/.test(line))
  const topLevelEnd = existingFirstSection === -1 ? lines.length : existingFirstSection
  const managedKeys = new Set(["model_provider", "model", "model_catalog_json"])
  const withoutManagedKeys = lines.filter((line, index) => {
    if (index >= topLevelEnd) return true
    const key = line.match(/^\s*([A-Za-z0-9_-]+)\s*=/)?.[1]
    return !key || !managedKeys.has(key)
  })
  const firstSection = withoutManagedKeys.findIndex((line) => /^\s*\[/.test(line))
  const insertionPoint = firstSection === -1 ? withoutManagedKeys.length : firstSection
  withoutManagedKeys.splice(
    insertionPoint,
    0,
    `model_provider = "unassigned"`,
    `model = ${tomlString(input.models[0]?.id ?? "")}`,
    `model_catalog_json = "unassigned-model-catalog.json"`,
  )
  const preserved = withoutManagedKeys.join("\n").replace(/\n+$/, "").trimEnd()
  return `${preserved}\n\n# Managed by unassigned. Existing user settings above are preserved.\n${provider}\n`
}

function codexAuthContent(existing: string, apiKey: string) {
  const parsed = existing.trim() ? JSON.parse(existing) : {}
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("Codex auth.json 不是 JSON 对象")
  return `${JSON.stringify({ ...parsed, OPENAI_API_KEY: apiKey }, null, 2)}\n`
}

function codexCatalogContent(input: ApiSwitchInput) {
  return `${JSON.stringify(
    {
      models: input.models.map((model) => ({
        model: model.id,
        displayName: model.name ?? model.id,
        baseInstructions: "",
      })),
    },
    null,
    2,
  )}\n`
}

async function assertSafeDirectory(path: string): Promise<boolean> {
  const missing: string[] = []
  let current = path
  while (true) {
    try {
      const info = await lstat(current)
      if (info.isSymbolicLink()) throw new Error(`拒绝使用符号链接目录: ${current}`)
      if (!info.isDirectory()) throw new Error(`配置路径的父级不是目录: ${current}`)
      return missing.length === 0
    } catch (error) {
      if (!isENOENT(error)) throw error
      const parent = dirname(current)
      if (parent === current) throw new Error(`配置路径不存在: ${path}`)
      missing.push(current)
      current = parent
    }
  }
}

async function ensureSafeDirectory(path: string) {
  const exists = await assertSafeDirectory(path)
  if (!exists) await mkdir(path, { recursive: true, mode: 0o700 })
  const info = await lstat(path)
  if (info.isSymbolicLink() || !info.isDirectory()) throw new Error(`拒绝使用不安全的配置目录: ${path}`)
  await chmod(path, 0o700)
}

async function readConfig(path: string): Promise<FileState> {
  const parentExists = await assertSafeDirectory(dirname(path))
  if (!parentExists) return { exists: false, content: "" }

  try {
    const info = await lstat(path)
    if (info.isSymbolicLink()) throw new Error(`拒绝读写符号链接配置: ${path}`)
    if (!info.isFile()) throw new Error(`配置路径不是普通文件: ${path}`)
    return { exists: true, content: await readFile(path, "utf8") }
  } catch (error) {
    if (isENOENT(error)) return { exists: false, content: "" }
    throw error
  }
}

async function writeAtomically(path: string, content: string) {
  const directory = dirname(path)
  await ensureSafeDirectory(directory)
  const current = await readConfig(path)
  if (current.exists) {
    const info = await lstat(path)
    if (info.isSymbolicLink()) throw new Error(`拒绝覆盖符号链接配置: ${path}`)
  }

  const temp = join(directory, `.${basename(path)}.unassigned-${process.pid}-${randomUUID()}.tmp`)
  const handle = await open(temp, "wx", 0o600)
  try {
    await handle.writeFile(content, "utf8")
    await handle.sync()
  } finally {
    await handle.close()
  }

  try {
    await chmod(temp, 0o600)
    const latest = await readConfig(path)
    if (latest.exists) {
      const info = await lstat(path)
      if (info.isSymbolicLink()) throw new Error(`拒绝覆盖符号链接配置: ${path}`)
    }
    await rename(temp, path)
    await chmod(path, 0o600)
  } finally {
    await unlink(temp).catch((error) => {
      if (!isENOENT(error)) throw error
    })
  }
}

async function unlinkRegularFile(path: string) {
  try {
    const info = await lstat(path)
    if (info.isSymbolicLink()) throw new Error(`拒绝删除符号链接配置: ${path}`)
    if (!info.isFile()) throw new Error(`拒绝删除非普通配置文件: ${path}`)
    await unlink(path)
  } catch (error) {
    if (!isENOENT(error)) throw error
  }
}

async function ensureSnapshot(path: string) {
  const backup = `${path}.unassigned-backup`
  const missing = `${path}.unassigned-missing`
  const backupInfo = await readOptionalSnapshot(backup)
  const missingInfo = await readOptionalSnapshot(missing)
  if (backupInfo && missingInfo) throw new Error(`配置快照状态无效: ${path}`)
  if (backupInfo || missingInfo) return

  const current = await readConfig(path)
  if (!current.exists) {
    await writeAtomically(missing, "")
    return
  }
  await writeAtomically(backup, current.content)
}

async function readOptionalSnapshot(path: string) {
  const parentExists = await assertSafeDirectory(dirname(path))
  if (!parentExists) return false
  try {
    const info = await lstat(path)
    if (info.isSymbolicLink()) throw new Error(`拒绝使用符号链接快照: ${path}`)
    if (!info.isFile()) throw new Error(`配置快照不是普通文件: ${path}`)
    return true
  } catch (error) {
    if (isENOENT(error)) return false
    throw error
  }
}

async function restoreSnapshot(path: string) {
  const parentExists = await assertSafeDirectory(dirname(path))
  if (!parentExists) throw new Error(`没有可恢复的配置备份: ${path}`)
  const backup = `${path}.unassigned-backup`
  const missing = `${path}.unassigned-missing`
  const hasBackup = await readOptionalSnapshot(backup)
  const hasMissing = await readOptionalSnapshot(missing)
  if (hasBackup && hasMissing) throw new Error(`配置快照状态无效: ${path}`)
  if (!hasBackup && !hasMissing) throw new Error(`没有可恢复的配置备份: ${path}`)

  const current = await readOptionalSnapshot(path)
  if (current && (await readConfig(path)).exists) {
    const info = await lstat(path)
    if (info.isSymbolicLink()) throw new Error(`拒绝从符号链接恢复配置: ${path}`)
  }

  if (hasMissing) {
    await unlinkRegularFile(path)
    await unlinkRegularFile(missing)
    return
  }

  await rename(backup, path)
  await chmod(path, 0o600)
}

function claudeContent(existing: string, input: ApiSwitchInput) {
  const parsed = existing.trim() ? JSON.parse(existing) : {}
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("Claude 配置不是 JSON 对象")
  if (parsed.env !== undefined && (!parsed.env || typeof parsed.env !== "object" || Array.isArray(parsed.env))) {
    throw new Error("Claude 配置的 env 必须是 JSON 对象")
  }

  const env = parsed.env ?? {}
  parsed.env = {
    ...env,
    ANTHROPIC_BASE_URL: input.baseURL,
    ANTHROPIC_AUTH_TOKEN: input.apiKey,
  }
  parsed.model = input.models[0]?.id
  parsed.unassigned = { models: input.models.map((model) => ({ id: model.id, name: model.name ?? model.id })) }
  return `${JSON.stringify(parsed, null, 2)}\n`
}

function maskSecret(content: string, secret: string) {
  return secret ? content.replaceAll(secret, "<redacted>") : content
}

export class ApiSwitchService {
  readonly #home: string
  #queue: Promise<void> = Promise.resolve()

  constructor(home = homedir()) {
    this.#home = home
  }

  async preview(target: ApiSwitchTarget, input: ApiSwitchInput): Promise<ApiSwitchPreview> {
    return this.#exclusive(() => this.#preview(target, normalizeInput(input)))
  }

  async apply(target: ApiSwitchTarget, input: ApiSwitchInput) {
    return this.#exclusive(() => this.#apply(target, normalizeInput(input)))
  }

  async restore(target: ApiSwitchTarget) {
    return this.#exclusive(async () => {
      const paths = target === "codex" ? [targetPath(this.#home, target), codexAuthPath(this.#home), codexCatalogPath(this.#home)] : [targetPath(this.#home, target)]
      for (const path of paths) await restoreSnapshot(path)
    })
  }

  async #preview(target: ApiSwitchTarget, input: ApiSwitchInput): Promise<ApiSwitchPreview> {
    const path = targetPath(this.#home, target)
    const current = await readConfig(path)
    const content = target === "codex" ? codexContent(current.content, input) : claudeContent(current.content, input)
    let changed = current.content !== content

    if (target === "codex") {
      const auth = await readConfig(codexAuthPath(this.#home))
      const authContent = codexAuthContent(auth.content, input.apiKey)
      const catalog = await readConfig(codexCatalogPath(this.#home))
      const catalogContent = codexCatalogContent(input)
      changed ||= auth.content !== authContent || catalog.content !== catalogContent
    }

    return {
      target,
      path,
      exists: current.exists,
      changed,
      content: maskSecret(content, input.apiKey),
    }
  }

  async #apply(target: ApiSwitchTarget, input: ApiSwitchInput) {
    const path = targetPath(this.#home, target)
    await ensureSafeDirectory(dirname(path))

    const current = await readConfig(path)
    const writes: PlannedWrite[] = [
      {
        path,
        content: target === "codex" ? codexContent(current.content, input) : claudeContent(current.content, input),
        previous: current,
      },
    ]

    if (target === "codex") {
      const authPath = codexAuthPath(this.#home)
      const catalogPath = codexCatalogPath(this.#home)
      const auth = await readConfig(authPath)
      const catalog = await readConfig(catalogPath)
      writes.push(
        { path: authPath, content: codexAuthContent(auth.content, input.apiKey), previous: auth },
        { path: catalogPath, content: codexCatalogContent(input), previous: catalog },
      )
    }

    for (const write of writes) await ensureSnapshot(write.path)

    const written: PlannedWrite[] = []
    try {
      for (const write of writes) {
        await writeAtomically(write.path, write.content)
        written.push(write)
      }
    } catch (error) {
      try {
        for (const write of written.reverse()) {
          if (write.previous.exists) await writeAtomically(write.path, write.previous.content)
          else await unlinkRegularFile(write.path)
        }
      } catch (rollbackError) {
        throw new Error(`API 配置应用失败，且回滚失败: ${String(rollbackError)}`, { cause: error })
      }
      throw error
    }

    return this.#preview(target, input)
  }

  async #exclusive<T>(operation: () => Promise<T>): Promise<T> {
    const previous = this.#queue
    let release!: () => void
    this.#queue = new Promise<void>((resolve) => {
      release = resolve
    })
    await previous
    try {
      return await operation()
    } finally {
      release()
    }
  }
}
