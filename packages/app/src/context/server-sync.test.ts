import { describe, expect, test } from "bun:test"
import type { Agent, Config } from "@opencode-ai/sdk/v2/client"
import { refreshAgentStore, updateGlobalConfigField } from "./server-sync"
import { canDisposeDirectory, pickDirectoriesToEvict } from "./global-sync/eviction"
import { estimateRootSessionTotal, loadRootSessionsWithFallback } from "./global-sync/session-load"

const agent = (name: string): Agent =>
  ({
    name,
    mode: "primary",
    permission: [],
    options: {},
  }) as Agent

describe("refreshAgentStore", () => {
  test("writes a freshly fetched list to the current child store", async () => {
    const next = [agent("unsigned cluster")]
    let written: Agent[] | undefined

    const applied = await refreshAgentStore({
      fetch: async () => next,
      isCurrent: () => true,
      set: (value) => {
        written = value
      },
    })

    expect(applied).toBe(true)
    expect(written).toBe(next)
  })

  test("does not write into a child replaced while the request was pending", async () => {
    const next = [agent("stale cluster")]
    let written: Agent[] | undefined
    let resolve!: (value: Agent[]) => void
    const pending = new Promise<Agent[]>((done) => {
      resolve = done
    })

    const request = refreshAgentStore({
      fetch: () => pending,
      isCurrent: () => false,
      set: (value) => {
        written = value
      },
    })
    resolve(next)

    expect(await request).toBe(false)
    expect(written).toBeUndefined()
  })
})

describe("updateGlobalConfigField", () => {
  test("updates query-backed config without mutating the readonly source", () => {
    let writes = 0
    const source = new Proxy<Config>(
      {
        model: "unsigned/old",
        agent: { existing: { model: "unsigned/old" } },
      },
      {
        set() {
          writes += 1
          return true
        },
        deleteProperty() {
          writes += 1
          return true
        },
      },
    )

    const next = updateGlobalConfigField(source, "agent", { replacement: { model: "unsigned/new" } })

    expect(writes).toBe(0)
    expect(source.agent).toEqual({ existing: { model: "unsigned/old" } })
    expect(next).not.toBe(source)
    expect(next.agent).toEqual({ replacement: { model: "unsigned/new" } })
  })

  test("supports functional updates and Solid Store deletion semantics", () => {
    const updated = updateGlobalConfigField({ disabled_providers: ["one"] }, "disabled_providers", (value: unknown) => [
      ...((value as string[] | undefined) ?? []),
      "two",
    ])
    const deleted = updateGlobalConfigField(updated, "disabled_providers", undefined)

    expect(updated.disabled_providers).toEqual(["one", "two"])
    expect("disabled_providers" in deleted).toBe(false)
  })
})

describe("pickDirectoriesToEvict", () => {
  test("keeps pinned stores and evicts idle stores", () => {
    const now = 5_000
    const picks = pickDirectoriesToEvict({
      stores: ["a", "b", "c", "d"],
      state: new Map([
        ["a", { lastAccessAt: 1_000 }],
        ["b", { lastAccessAt: 4_900 }],
        ["c", { lastAccessAt: 4_800 }],
        ["d", { lastAccessAt: 3_000 }],
      ]),
      pins: new Set(["a"]),
      max: 2,
      ttl: 1_500,
      now,
    })

    expect(picks).toEqual(["d", "c"])
  })
})

describe("loadRootSessionsWithFallback", () => {
  test("uses limited roots query when supported", async () => {
    const calls: Array<{ directory: string; roots: true; limit?: number }> = []

    const result = await loadRootSessionsWithFallback({
      directory: "dir",
      limit: 10,
      list: async (query) => {
        calls.push(query)
        return { data: [] }
      },
    })

    expect(result.data).toEqual([])
    expect(result.limited).toBe(true)
    expect(calls).toEqual([{ directory: "dir", roots: true, limit: 10 }])
  })

  test("falls back to full roots query on limited-query failure", async () => {
    const calls: Array<{ directory: string; roots: true; limit?: number }> = []

    const result = await loadRootSessionsWithFallback({
      directory: "dir",
      limit: 25,
      list: async (query) => {
        calls.push(query)
        if (query.limit) throw new Error("unsupported")
        return { data: [] }
      },
    })

    expect(result.data).toEqual([])
    expect(result.limited).toBe(false)
    expect(calls).toEqual([
      { directory: "dir", roots: true, limit: 25 },
      { directory: "dir", roots: true },
    ])
  })
})

describe("estimateRootSessionTotal", () => {
  test("keeps exact total for full fetches", () => {
    expect(estimateRootSessionTotal({ count: 42, limit: 10, limited: false })).toBe(42)
  })

  test("marks has-more for full-limit limited fetches", () => {
    expect(estimateRootSessionTotal({ count: 10, limit: 10, limited: true })).toBe(11)
  })

  test("keeps exact total when limited fetch is under limit", () => {
    expect(estimateRootSessionTotal({ count: 9, limit: 10, limited: true })).toBe(9)
  })
})

describe("canDisposeDirectory", () => {
  test("rejects pinned or inflight directories", () => {
    expect(
      canDisposeDirectory({
        directory: "dir",
        hasStore: true,
        pinned: true,
        booting: false,
        loadingSessions: false,
      }),
    ).toBe(false)
    expect(
      canDisposeDirectory({
        directory: "dir",
        hasStore: true,
        pinned: false,
        booting: true,
        loadingSessions: false,
      }),
    ).toBe(false)
    expect(
      canDisposeDirectory({
        directory: "dir",
        hasStore: true,
        pinned: false,
        booting: false,
        loadingSessions: true,
      }),
    ).toBe(false)
  })

  test("accepts idle unpinned directory store", () => {
    expect(
      canDisposeDirectory({
        directory: "dir",
        hasStore: true,
        pinned: false,
        booting: false,
        loadingSessions: false,
      }),
    ).toBe(true)
  })
})
