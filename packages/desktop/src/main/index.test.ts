import { describe, expect, test } from "bun:test"
import { Cause, Deferred, Effect, Exit, Fiber } from "effect"
import { forwardInitializationFailure } from "./initialization"

describe("desktop initialization", () => {
  const failure = new Error("sidecar startup failed")
  const expectFailure = (exit: Exit.Exit<unknown, unknown>) => {
    expect(Exit.isFailure(exit)).toBe(true)
    if (Exit.isSuccess(exit)) return
    expect(Cause.squash(exit.cause)).toBe(failure)
  }

  test("forwards loading task failures before renderer initialization", () => {
    const exit = Effect.runSync(
      Effect.gen(function* () {
        const initialization = yield* Deferred.make<never, unknown>()
        yield* forwardInitializationFailure(initialization)(Effect.die(failure)).pipe(Effect.exit)
        return yield* Deferred.await(initialization).pipe(Effect.exit)
      }),
    )

    expectFailure(exit)
  })

  test("forwards loading task failures while renderer initialization waits", () => {
    const exit = Effect.runSync(
      Effect.gen(function* () {
        const initialization = yield* Deferred.make<never, unknown>()
        const waiting = yield* Deferred.await(initialization).pipe(Effect.exit, Effect.forkChild)
        yield* forwardInitializationFailure(initialization)(Effect.die(failure)).pipe(Effect.exit)
        return yield* Fiber.join(waiting)
      }),
    )

    expectFailure(exit)
  })

  test("starts the unsigned account gate before waiting for sidecar health", async () => {
    const source = await Bun.file(new URL("./index.ts", import.meta.url)).text()
    const loginShell = source.indexOf("showLoginState({")
    const gateStart = source.indexOf("const startupGateTask")
    const healthWait = source.indexOf("yield* Fiber.await(loadingTask)")

    expect(loginShell).toBeGreaterThan(-1)
    expect(gateStart).toBeGreaterThan(-1)
    expect(gateStart).toBeGreaterThan(loginShell)
    expect(healthWait).toBeGreaterThan(gateStart)
    expect(source).toContain("yield* Fiber.join(startupGateTask)")
  })
})
