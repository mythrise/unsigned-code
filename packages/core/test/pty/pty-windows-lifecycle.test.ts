import { describe, expect, test } from "bun:test"
import { existsSync, mkdirSync, readdirSync } from "node:fs"
import os from "node:os"
import path from "node:path"
import { Deferred, Effect, Exit, Layer } from "effect"
import { Config } from "@opencode-ai/core/config"
import { AppNodeBuilder } from "@opencode-ai/core/effect/app-node-builder"
import { LayerNode } from "@opencode-ai/core/effect/layer-node"
import { EventV2 } from "@opencode-ai/core/event"
import { Location } from "@opencode-ai/core/location"
import { Pty } from "@opencode-ai/core/pty"
import type { PtyID } from "@opencode-ai/core/pty/schema"
import { AbsolutePath } from "@opencode-ai/core/schema"
import { location } from "../fixture/location"
import { tmpdir } from "../fixture/tmpdir"
import { MAX_WINDOWS_CWD_LENGTH } from "../../src/windows-cwd"

const windowsTest = process.platform === "win32" ? test : test.skip

function makeLongCwd(root: string) {
  let cwd = root
  let index = 0
  while (cwd.length <= MAX_WINDOWS_CWD_LENGTH + 32) {
    cwd = path.join(cwd, `segment ${String(index).padStart(2, "0")} with spaces`)
    mkdirSync(cwd)
    index += 1
  }
  return cwd
}

function makePtyLayer(cwd: string) {
  const configLayer = Layer.mock(Config.Service)({ entries: () => Effect.succeed([]) })
  const locationLayer = Layer.succeed(
    Location.Service,
    Location.Service.of(location({ directory: AbsolutePath.make(cwd) })),
  )
  return AppNodeBuilder.build(LayerNode.group([Pty.node, EventV2.node]), [
    [Config.node, configLayer],
    [Location.node, locationLayer],
  ])
}

function runPty<A, E>(cwd: string, body: (pty: Pty.Interface) => Effect.Effect<A, E>) {
  return Effect.gen(function* () {
    const pty = yield* Pty.Service
    return yield* body(pty)
  }).pipe(Effect.scoped, Effect.provide(makePtyLayer(cwd)))
}

function aliasesInTemp() {
  return readdirSync(os.tmpdir())
    .filter((entry) => entry.startsWith("opencode-cwd-"))
    .sort()
}

const observeSession = Effect.fn("PtyWindowsLifecycleTest.observeSession")(function* (pty: Pty.Interface, id: PtyID) {
  const ready = yield* Deferred.make<string>()
  const ended = yield* Deferred.make<{ exitCode?: number }>()
  let received = ""
  let readyDelivered = false
  let endDelivered = false
  const attachment = yield* pty.attach(id, {
    onData: (chunk) => {
      received += chunk
      const match = Array.from(received.matchAll(/__UNSIGNED_CWD__(.*?)__END__/gs)).find(
        (candidate) => candidate[1] !== "%CD%",
      )
      if (match && !readyDelivered) {
        readyDelivered = true
        Deferred.doneUnsafe(ready, Effect.succeed(match[1]))
      }
    },
    onEnd: (event) => {
      if (endDelivered) return
      endDelivered = true
      Deferred.doneUnsafe(ended, Effect.succeed(event))
    },
  })
  attachment.activate()
  yield* pty.write(id, "echo __UNSIGNED_CWD__%CD%__END__\r")
  const alias = yield* Deferred.await(ready).pipe(Effect.timeout("5 seconds"))
  expect(existsSync(alias)).toBe(true)
  return { alias, ended, attachment }
})

describe("Windows PTY long-cwd lifecycle", () => {
  windowsTest("keeps the junction alias alive and preserves Info.cwd", async () => {
    await using tmp = await tmpdir()
    const cwd = makeLongCwd(tmp.path)
    const result = await Effect.runPromise(
      runPty(cwd, (pty) =>
        Effect.gen(function* () {
          const info = yield* pty.create({ command: "cmd.exe", args: ["/d", "/q"], cwd })
          const observed = yield* observeSession(pty, info.id)
          expect(info.cwd).toBe(cwd)
          expect(observed.alias).not.toBe(cwd)
          expect(observed.alias.length).toBeLessThanOrEqual(MAX_WINDOWS_CWD_LENGTH)
          expect(existsSync(observed.alias)).toBe(true)
          return { alias: observed.alias, info }
        }),
      ),
    )

    expect(result.info.cwd).toBe(cwd)
    expect(existsSync(result.alias)).toBe(false)
  })

  windowsTest("removes a running junction alias when the session is removed", async () => {
    await using tmp = await tmpdir()
    const cwd = makeLongCwd(tmp.path)
    const result = await Effect.runPromise(
      runPty(cwd, (pty) =>
        Effect.gen(function* () {
          const info = yield* pty.create({ command: "cmd.exe", args: ["/d", "/q"], cwd })
          const observed = yield* observeSession(pty, info.id)
          yield* pty.remove(info.id)
          expect(existsSync(observed.alias)).toBe(false)
          expect(yield* pty.get(info.id).pipe(Effect.exit)).toSatisfy(Exit.isFailure)
          return observed.alias
        }),
      ),
    )

    expect(existsSync(result)).toBe(false)
  })

  windowsTest("removes a junction alias after natural process exit", async () => {
    await using tmp = await tmpdir()
    const cwd = makeLongCwd(tmp.path)
    const result = await Effect.runPromise(
      runPty(cwd, (pty) =>
        Effect.gen(function* () {
          const info = yield* pty.create({ command: "cmd.exe", args: ["/d", "/q"], cwd })
          const observed = yield* observeSession(pty, info.id)
          yield* pty.write(info.id, "exit 7\r")
          expect(yield* Deferred.await(observed.ended).pipe(Effect.timeout("5 seconds"))).toEqual({ exitCode: 7 })
          const exited = yield* pty.get(info.id)
          expect(exited.status).toBe("exited")
          expect(exited.cwd).toBe(cwd)
          expect(existsSync(observed.alias)).toBe(false)
          return observed.alias
        }),
      ),
    )

    expect(existsSync(result)).toBe(false)
  })

  windowsTest("cleans a junction alias when PTY startup fails", async () => {
    await using tmp = await tmpdir()
    const cwd = makeLongCwd(tmp.path)
    const before = aliasesInTemp()
    const result = await Effect.runPromise(
      runPty(cwd, (pty) => pty.create({ command: "unsigned-missing-pty-command.exe", cwd }).pipe(Effect.exit)),
    )

    expect(Exit.isFailure(result)).toBe(true)
    expect(aliasesInTemp()).toEqual(before)
  })

  windowsTest("cleans a running junction alias when the PTY service scope closes", async () => {
    await using tmp = await tmpdir()
    const cwd = makeLongCwd(tmp.path)
    const result = await Effect.runPromise(
      runPty(cwd, (pty) =>
        Effect.gen(function* () {
          const info = yield* pty.create({ command: "cmd.exe", args: ["/d", "/q"], cwd })
          const observed = yield* observeSession(pty, info.id)
          expect(info.status).toBe("running")
          expect(existsSync(observed.alias)).toBe(true)
          return observed.alias
        }),
      ),
    )

    expect(existsSync(result)).toBe(false)
  })
})
