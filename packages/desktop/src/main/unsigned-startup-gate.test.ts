import { describe, expect, test } from "bun:test"
import type { UnsignedAccountState } from "../shared/unsigned-account"
import { createUnsignedStartupGate } from "./unsigned-startup-gate"

const signedOut = (): UnsignedAccountState => ({ status: "signed-out", externalTokens: [] })
const ready = (): UnsignedAccountState => ({
  status: "ready",
  user: { id: 1, username: "alice" },
  internalToken: {
    id: 2,
    name: "unassigned code 内置密钥",
    keyMask: "sk-in•••",
    enabled: true,
    internal: true,
    day: { limitUSD: null },
    week: { limitUSD: null },
    month: { limitUSD: null },
    projects: [],
  },
  externalTokens: [],
})

describe("unsigned startup gate", () => {
  test("shows login first and releases the desktop after a successful retry", async () => {
    const states = [signedOut(), ready()]
    const events: string[] = []
    const gate = createUnsignedStartupGate({
      bootstrap: async () => states.shift() ?? ready(),
      showLogin: () => events.push("login"),
      showMain: () => events.push("main"),
    })

    expect((await gate.resolve()).status).toBe("signed-out")
    expect(gate.isReleased()).toBe(false)
    expect((await gate.resolve()).status).toBe("ready")
    expect(gate.isReleased()).toBe(true)
    expect(events).toEqual(["login", "main"])
  })

  test("coalesces account probes and never opens duplicate main windows", async () => {
    let finish!: (state: UnsignedAccountState) => void
    let probes = 0
    let mainWindows = 0
    const gate = createUnsignedStartupGate({
      bootstrap: () => {
        probes += 1
        return new Promise((resolve) => {
          finish = resolve
        })
      },
      showLogin: () => undefined,
      showMain: () => {
        mainWindows += 1
      },
    })

    const first = gate.resolve()
    const second = gate.resolve()
    expect(probes).toBe(1)
    finish(ready())
    await Promise.all([first, second])
    await gate.resolve()

    expect(probes).toBe(1)
    expect(mainWindows).toBe(1)
  })
})
