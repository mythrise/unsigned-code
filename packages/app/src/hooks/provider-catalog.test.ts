import { expect, test } from "bun:test"
import type { NormalizedProviderListResponse } from "@opencode-ai/session-ui/context"
import { selectProviderCatalog, selectUnsignedProviderCatalog } from "./provider-catalog"

const catalog = (id: string): NormalizedProviderListResponse => ({
  all: new Map([[id, { id, name: id, source: "api", env: [], options: {}, models: {} }]]),
  connected: [id],
  default: { [id]: `${id}-model` },
})

test("selects the ready catalog for an explicit directory", () => {
  const directory = catalog("directory")

  expect(
    selectProviderCatalog({
      explicit: true,
      directory: "/repo",
      catalog: { ready: true, providers: directory },
    }),
  ).toBe(directory)
})

test("returns an empty catalog while an explicit directory is unresolved", () => {
  expect(selectProviderCatalog({ explicit: true })).toEqual({ all: new Map(), connected: [], default: {} })
  expect(
    selectProviderCatalog({
      explicit: true,
      directory: "/repo",
      catalog: { ready: false, providers: catalog("directory") },
    }),
  ).toEqual({ all: new Map(), connected: [], default: {} })
})

test("uses the route catalog when it is ready", () => {
  const directory = catalog("directory")

  expect(
    selectProviderCatalog({
      explicit: false,
      directory: "/repo",
      catalog: { ready: true, providers: directory },
      global: catalog("global"),
    }),
  ).toBe(directory)
})

test("falls back to the global catalog for route consumers", () => {
  const global = catalog("global")

  expect(selectProviderCatalog({ explicit: false, global })).toBe(global)
  expect(
    selectProviderCatalog({
      explicit: false,
      directory: "/repo",
      catalog: { ready: false, providers: catalog("directory") },
      global,
    }),
  ).toBe(global)
})

test("restricts the catalog to the unsigned provider", () => {
  const unsigned = catalog("unsigned")
  const opencode = catalog("opencode")
  const mixed: NormalizedProviderListResponse = {
    all: new Map([...unsigned.all, ...opencode.all]),
    connected: ["opencode", "unsigned"],
    default: { opencode: "zen", unsigned: "gpt-5.6-sol" },
  }

  expect(selectUnsignedProviderCatalog(mixed)).toEqual({
    all: unsigned.all,
    connected: ["unsigned"],
    default: { unsigned: "gpt-5.6-sol" },
  })
})

test("returns an empty catalog when unsigned is unavailable", () => {
  expect(selectUnsignedProviderCatalog(catalog("opencode"))).toEqual({ all: new Map(), connected: [], default: {} })
})
