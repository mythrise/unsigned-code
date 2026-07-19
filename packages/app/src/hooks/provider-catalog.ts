import type { NormalizedProviderListResponse } from "@opencode-ai/session-ui/context"

const emptyProviderCatalog: NormalizedProviderListResponse = { all: new Map(), connected: [], default: {} }

type DirectoryCatalog = {
  ready: boolean
  providers: NormalizedProviderListResponse
}

type ProviderCatalogInput =
  | {
      explicit: true
      directory?: string
      catalog?: DirectoryCatalog
    }
  | {
      explicit: false
      directory?: string
      catalog?: DirectoryCatalog
      global: NormalizedProviderListResponse
    }

export function selectProviderCatalog(input: ProviderCatalogInput) {
  if (input.directory && input.catalog?.ready) return input.catalog.providers
  if (input.explicit) return emptyProviderCatalog
  return input.global
}

export function selectUnsignedProviderCatalog(catalog: NormalizedProviderListResponse): NormalizedProviderListResponse {
  const unsigned = catalog.all.get("unsigned")
  if (!unsigned) return emptyProviderCatalog
  const model = catalog.default.unsigned
  return {
    all: new Map([["unsigned", unsigned]]),
    connected: catalog.connected.includes("unsigned") ? ["unsigned"] : [],
    default: model ? { unsigned: model } : {},
  }
}
