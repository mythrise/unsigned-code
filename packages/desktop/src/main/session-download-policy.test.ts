import { describe, expect, test } from "bun:test"
import type { Session } from "electron"
import { blockSessionDownloads } from "./session-download-policy"

describe("isolated session download policy", () => {
  test("registers one download blocker per session and cancels downloads", () => {
    const listeners: Array<(event: { preventDefault(): void }) => void> = []
    const session = {
      on(event: string, listener: (event: { preventDefault(): void }) => void) {
        expect(event).toBe("will-download")
        listeners.push(listener)
        return session
      },
    } as unknown as Session

    expect(blockSessionDownloads(session)).toBe(true)
    expect(blockSessionDownloads(session)).toBe(false)
    expect(listeners).toHaveLength(1)

    let prevented = false
    listeners[0]?.({ preventDefault: () => (prevented = true) })
    expect(prevented).toBe(true)
  })

  test("registers blockers independently for different sessions", () => {
    const calls: string[] = []
    const makeSession = (name: string) =>
      ({
        on() {
          calls.push(name)
          return this
        },
      }) as unknown as Session

    expect(blockSessionDownloads(makeSession("first"))).toBe(true)
    expect(blockSessionDownloads(makeSession("second"))).toBe(true)
    expect(calls).toEqual(["first", "second"])
  })
})
