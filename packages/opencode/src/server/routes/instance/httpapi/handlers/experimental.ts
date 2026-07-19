import { Account } from "@/account/account"
import { Agent } from "@/agent/agent"
import { Auth } from "@/auth"
import { BackgroundJob } from "@/background/job"
import { Config } from "@/config/config"
import { InstanceState } from "@/effect/instance-state"
import { RuntimeFlags } from "@/effect/runtime-flags"
import { MCP } from "@/mcp"
import { Provider } from "@/provider/provider"
import { Project } from "@/project/project"
import { Session } from "@/session/session"
import type { SessionID } from "@/session/schema"
import { ToolJsonSchema } from "@/tool/json-schema"
import { ToolRegistry } from "@/tool/registry"
import { Worktree } from "@/worktree"
import { ProviderV2 } from "@opencode-ai/core/provider"
import { Effect, Option } from "effect"
import * as HttpServerResponse from "effect/unstable/http/HttpServerResponse"
import { HttpApiBuilder, HttpApiError } from "effect/unstable/httpapi"
import { InstanceHttpApi } from "../api"
import {
  ConsoleSwitchPayload,
  SessionListQuery,
  ToolListQuery,
  UNSIGNED_SKIN_MAX_PROMPT_LENGTH,
  UNSIGNED_SKIN_MAX_REFERENCE_BASE64_LENGTH,
  UnsignedSkinGenerateInput,
  WorktreeApiError,
} from "../groups/experimental"
import { createOpenAICompatible } from "@ai-sdk/openai-compatible"
import { generateImage } from "ai"

const UNSIGNED_PROVIDER_ID = "unsigned"
const UNSIGNED_IMAGE_MODEL = "gpt-image-2"
const UNSIGNED_IMAGE_BASE_URL = "https://newapi.54-249-214-114.sslip.io/v1"

function authKey(info: Auth.Info | undefined) {
  if (!info) return
  if (info.type === "api") return info.key
  if (info.type === "wellknown") return info.token
  return
}

function skinImageDataUrl(input: typeof UnsignedSkinGenerateInput.Type) {
  if (!input.referenceImage) return
  const { mediaType, base64 } = input.referenceImage
  if (base64.length > UNSIGNED_SKIN_MAX_REFERENCE_BASE64_LENGTH || base64.length % 4 === 1) return
  return `data:${mediaType === "image/jpg" ? "image/jpeg" : mediaType};base64,${base64}`
}

function mapWorktreeError<A, R>(self: Effect.Effect<A, Worktree.Error, R>) {
  return self.pipe(
    Effect.mapError((error) => new WorktreeApiError({ name: error._tag, data: { message: error.message } })),
  )
}

export const experimentalHandlers = HttpApiBuilder.group(InstanceHttpApi, "experimental", (handlers) =>
  Effect.gen(function* () {
    const account = yield* Account.Service
    const agents = yield* Agent.Service
    const auth = yield* Auth.Service
    const config = yield* Config.Service
    const mcp = yield* MCP.Service
    const project = yield* Project.Service
    const registry = yield* ToolRegistry.Service
    const providerSvc = yield* Provider.Service
    const worktreeSvc = yield* Worktree.Service
    const sessions = yield* Session.Service
    const background = yield* BackgroundJob.Service
    const flags = yield* RuntimeFlags.Service

    const unsignedSkin = Effect.fn("ExperimentalHttpApi.unsignedSkin")(function* (ctx: {
      payload: typeof UnsignedSkinGenerateInput.Type
    }) {
      const prompt = ctx.payload.prompt.trim()
      if (prompt.length < 4 || prompt.length > UNSIGNED_SKIN_MAX_PROMPT_LENGTH) {
        return yield* Effect.fail(new HttpApiError.BadRequest({}))
      }

      const reference = skinImageDataUrl(ctx.payload)
      if (ctx.payload.referenceImage && !reference) {
        return yield* Effect.fail(new HttpApiError.BadRequest({}))
      }

      const key = authKey(yield* auth.get(UNSIGNED_PROVIDER_ID).pipe(Effect.orDie))
      if (!key) return yield* Effect.fail(new HttpApiError.BadRequest({}))

      const provider = yield* providerSvc
        .getProvider(ProviderV2.ID.make(UNSIGNED_PROVIDER_ID))
        .pipe(Effect.catch(() => Effect.succeed(undefined)))
      const configuredModel = provider?.models[UNSIGNED_IMAGE_MODEL]
      const baseURL =
        (typeof provider?.options.baseURL === "string" && provider.options.baseURL) ||
        configuredModel?.api.url ||
        UNSIGNED_IMAGE_BASE_URL
      const imageProvider = createOpenAICompatible({
        name: UNSIGNED_PROVIDER_ID,
        baseURL,
        apiKey: key,
        headers: configuredModel?.headers,
      })

      const result = yield* Effect.tryPromise({
        try: () =>
          generateImage({
            model: imageProvider.imageModel(UNSIGNED_IMAGE_MODEL),
            prompt: reference ? { text: prompt, images: [reference] } : prompt,
            n: 1,
            size: "1536x1024",
            maxRetries: 0,
          }),
        catch: () => new HttpApiError.BadRequest({}),
      }).pipe(
        Effect.timeoutOrElse({
          duration: "120 seconds",
          orElse: () => Effect.fail(new HttpApiError.BadRequest({})),
        }),
      )

      const image = result.image
      if (!image?.base64 || image.base64.length > UNSIGNED_SKIN_MAX_REFERENCE_BASE64_LENGTH) {
        return yield* Effect.fail(new HttpApiError.BadRequest({}))
      }
      return {
        dataUrl: `data:${image.mediaType || "image/png"};base64,${image.base64}`,
        model: UNSIGNED_IMAGE_MODEL,
        mediaType: image.mediaType || "image/png",
      }
    })

    const capabilities = Effect.fn("ExperimentalHttpApi.capabilities")(function* () {
      return { backgroundSubagents: flags.experimentalBackgroundSubagents }
    })

    const getConsole = Effect.fn("ExperimentalHttpApi.console")(function* () {
      const [state, groups] = yield* Effect.all(
        [
          config.getConsoleState(),
          account.orgsByAccount().pipe(Effect.catch(() => Effect.fail(new HttpApiError.InternalServerError({})))),
        ],
        {
          concurrency: "unbounded",
        },
      )
      return {
        consoleManagedProviders: state.consoleManagedProviders,
        ...(state.activeOrgName ? { activeOrgName: state.activeOrgName } : {}),
        switchableOrgCount: groups.reduce((count, group) => count + group.orgs.length, 0),
      }
    })

    const listConsoleOrgs = Effect.fn("ExperimentalHttpApi.consoleOrgs")(function* () {
      const [groups, active] = yield* Effect.all(
        [
          account.orgsByAccount().pipe(Effect.catch(() => Effect.fail(new HttpApiError.InternalServerError({})))),
          account.active().pipe(Effect.catch(() => Effect.fail(new HttpApiError.InternalServerError({})))),
        ],
        {
          concurrency: "unbounded",
        },
      )
      const info = Option.getOrUndefined(active)
      return {
        orgs: groups.flatMap((group) =>
          group.orgs.map((org) => ({
            accountID: group.account.id,
            accountEmail: group.account.email,
            accountUrl: group.account.url,
            orgID: org.id,
            orgName: org.name,
            active: !!info && info.id === group.account.id && info.active_org_id === org.id,
          })),
        ),
      }
    })

    const switchConsole = Effect.fn("ExperimentalHttpApi.consoleSwitch")(function* (ctx: {
      payload: typeof ConsoleSwitchPayload.Type
    }) {
      yield* account
        .use(ctx.payload.accountID, Option.some(ctx.payload.orgID))
        .pipe(Effect.catch(() => Effect.fail(new HttpApiError.BadRequest({}))))
      return true
    })

    const tool = Effect.fn("ExperimentalHttpApi.tool")(function* (ctx: { query: typeof ToolListQuery.Type }) {
      const list = yield* registry.tools({
        providerID: ctx.query.provider,
        modelID: ctx.query.model,
        agent: yield* agents.defaultInfo(),
      })
      return list.map((item) => ({
        id: item.id,
        description: item.description,
        parameters: ToolJsonSchema.fromTool(item),
      }))
    })

    const toolIDs = Effect.fn("ExperimentalHttpApi.toolIDs")(function* () {
      return yield* registry.ids()
    })

    const worktree = Effect.fn("ExperimentalHttpApi.worktree")(function* () {
      const ctx = yield* InstanceState.context
      return yield* project.sandboxes(ctx.project.id)
    })

    const worktreeCreate = Effect.fn("ExperimentalHttpApi.worktreeCreate")(function* (ctx: {
      payload: typeof Worktree.CreateInput.Type | void
    }) {
      return yield* mapWorktreeError(worktreeSvc.create(ctx.payload ?? undefined))
    })

    const worktreeRemove = Effect.fn("ExperimentalHttpApi.worktreeRemove")(function* (input: {
      payload: Worktree.RemoveInput
    }) {
      const ctx = yield* InstanceState.context
      yield* mapWorktreeError(worktreeSvc.remove(input.payload))
      yield* project.removeSandbox(ctx.project.id, input.payload.directory)
      return true
    })

    const worktreeReset = Effect.fn("ExperimentalHttpApi.worktreeReset")(function* (ctx: {
      payload: Worktree.ResetInput
    }) {
      yield* mapWorktreeError(worktreeSvc.reset(ctx.payload))
      return true
    })

    const session = Effect.fn("ExperimentalHttpApi.session")(function* (ctx: { query: typeof SessionListQuery.Type }) {
      const limit = ctx.query.limit ?? 100
      const directory = ctx.query.directory ? yield* InstanceState.directory : undefined
      const all = yield* sessions.listGlobal({
        directory,
        roots: ctx.query.roots,
        start: ctx.query.start,
        cursor: ctx.query.cursor,
        search: ctx.query.search,
        limit: limit + 1,
        archived: ctx.query.archived,
      })
      const list = all.length > limit ? all.slice(0, limit) : all
      return HttpServerResponse.jsonUnsafe(list, {
        headers:
          all.length > limit && list.length > 0
            ? { "x-next-cursor": String(list[list.length - 1].time.updated) }
            : undefined,
      })
    })

    const sessionBackground = Effect.fn("ExperimentalHttpApi.sessionBackground")(function* (ctx: {
      params: { sessionID: SessionID }
    }) {
      if (!flags.experimentalBackgroundSubagents) return false
      const jobs = (yield* background.list()).filter(
        (job) =>
          job.type === "task" &&
          job.status === "running" &&
          job.metadata?.parentSessionId === ctx.params.sessionID &&
          job.metadata.background !== true,
      )
      const promoted = yield* Effect.forEach(jobs, (job) => background.promote(job.id), { concurrency: "unbounded" })
      return promoted.some((job) => job !== undefined)
    })

    const resource = Effect.fn("ExperimentalHttpApi.resource")(function* () {
      return yield* mcp.resources()
    })

    return handlers
      .handle("capabilities", capabilities)
      .handle("unsignedSkin", unsignedSkin)
      .handle("console", getConsole)
      .handle("consoleOrgs", listConsoleOrgs)
      .handle("consoleSwitch", switchConsole)
      .handle("tool", tool)
      .handle("toolIDs", toolIDs)
      .handle("worktree", worktree)
      .handle("worktreeCreate", worktreeCreate)
      .handle("worktreeRemove", worktreeRemove)
      .handle("worktreeReset", worktreeReset)
      .handle("session", session)
      .handle("sessionBackground", sessionBackground)
      .handle("resource", resource)
  }),
)
