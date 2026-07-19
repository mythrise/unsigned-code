import { createSimpleContext } from "@opencode-ai/ui/context"
import { createEffect, createMemo, onCleanup, type ParentProps } from "solid-js"
import { createStore } from "solid-js/store"
import { Persist, persisted } from "@/utils/persist"
import { dataUrlParts } from "./skin-image"

export type UnsignedSkinSource = "preset" | "upload" | "generated"

export type UnsignedSkin = {
  id: string
  name: string
  source: UnsignedSkinSource
  /** A CSS background-image value. Custom images are data URLs only. */
  background: string
  prompt?: string
  createdAt?: number
}

export const UNSIGNED_SKIN_PRESETS: UnsignedSkin[] = [
  {
    id: "unsigned",
    name: "银黑基准",
    source: "preset",
    background: "linear-gradient(135deg, #07080b 0%, #11141a 45%, #2a2e35 100%)",
  },
  {
    id: "graphite-silver",
    name: "石墨银线",
    source: "preset",
    background:
      "radial-gradient(circle at 82% 18%, rgba(224, 232, 242, .23), transparent 34%), linear-gradient(120deg, #08090c 0%, #171a20 52%, #4e5662 100%)",
  },
  {
    id: "aurora-noir",
    name: "极光暗夜",
    source: "preset",
    background:
      "radial-gradient(circle at 82% 20%, rgba(73, 180, 169, .36), transparent 32%), radial-gradient(circle at 68% 76%, rgba(81, 82, 186, .28), transparent 36%), linear-gradient(135deg, #06090d 0%, #101925 52%, #1d2533 100%)",
  },
  {
    id: "violet-circuit",
    name: "紫夜电路",
    source: "preset",
    background:
      "radial-gradient(circle at 78% 28%, rgba(173, 104, 255, .34), transparent 28%), repeating-linear-gradient(118deg, rgba(206, 174, 255, .08) 0 1px, transparent 1px 48px), linear-gradient(135deg, #09070e 0%, #171124 55%, #32234b 100%)",
  },
  {
    id: "copper-night",
    name: "铜光夜航",
    source: "preset",
    background:
      "radial-gradient(circle at 84% 22%, rgba(231, 148, 76, .32), transparent 30%), linear-gradient(145deg, #0b0908 0%, #1d1714 48%, #4a3025 100%)",
  },
]

type SkinState = {
  activeId: string
  custom: UnsignedSkin[]
}

const DEFAULT_STATE: SkinState = { activeId: "unsigned", custom: [] }
const CUSTOM_LIMIT = 8
const MAX_SKIN_ID_LENGTH = 128
const MAX_SKIN_NAME_LENGTH = 120
const MAX_SKIN_PROMPT_LENGTH = 4_000

const PRESET_IDS = new Set(UNSIGNED_SKIN_PRESETS.map((item) => item.id))

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function safeImageDataUrl(value: string) {
  // The value is later interpolated into a quoted CSS url().  Restricting it
  // to the image MIME allow-list and base64 alphabet prevents CSS/data URL
  // injection as well as unexpectedly large values in the persisted store.
  return dataUrlParts(value) !== undefined
}

function validSkin(value: unknown): value is UnsignedSkin {
  if (!isRecord(value)) return false
  const item = value
  const source = item.source
  const id = item.id
  const name = item.name
  const background = item.background
  if (source !== "upload" && source !== "generated") return false
  if (
    typeof id !== "string" ||
    id.length === 0 ||
    id.length > MAX_SKIN_ID_LENGTH ||
    !/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(id) ||
    PRESET_IDS.has(id)
  ) {
    return false
  }
  if (typeof name !== "string" || name.trim().length === 0 || name.length > MAX_SKIN_NAME_LENGTH) return false
  if (typeof background !== "string" || !safeImageDataUrl(background)) return false
  if (item.prompt !== undefined && (typeof item.prompt !== "string" || item.prompt.length > MAX_SKIN_PROMPT_LENGTH)) {
    return false
  }
  if (item.createdAt !== undefined && (typeof item.createdAt !== "number" || !Number.isFinite(item.createdAt))) {
    return false
  }
  return true
}

function migrate(value: unknown): SkinState {
  if (!isRecord(value)) return DEFAULT_STATE
  const item = value
  const custom = Array.isArray(item.custom) ? item.custom.filter(validSkin).slice(0, CUSTOM_LIMIT) : []
  const candidate = typeof item.activeId === "string" ? item.activeId : DEFAULT_STATE.activeId
  const activeId =
    PRESET_IDS.has(candidate) || custom.some((skin) => skin.id === candidate) ? candidate : DEFAULT_STATE.activeId
  return { activeId, custom }
}

export function skinBackgroundStyle(skin: UnsignedSkin) {
  if (skin.source === "preset") {
    // Never trust a persisted preset's background string.  Presets are a
    // compile-time allow-list; this also protects callers that construct a
    // skin object manually.
    return UNSIGNED_SKIN_PRESETS.find((item) => item.id === skin.id)?.background ?? UNSIGNED_SKIN_PRESETS[0].background
  }
  if (!safeImageDataUrl(skin.background)) return UNSIGNED_SKIN_PRESETS[0].background
  return `url("${skin.background}")`
}

export const { use: useSkin, provider: SkinProvider } = createSimpleContext({
  name: "UnsignedSkin",
  // `persisted` is asynchronous for the desktop storage adapter.  Keep the
  // provider gated until the saved skin has been normalised and loaded so the
  // first rendered frame cannot briefly apply a stale/invalid background.
  gate: true,
  init: () => {
    const [store, setStore, , ready] = persisted(
      { ...Persist.global("unsigned-skin-state"), migrate },
      createStore<SkinState>(DEFAULT_STATE),
    )

    const all = createMemo(() => [...UNSIGNED_SKIN_PRESETS, ...store.custom])
    const active = createMemo(() => all().find((item) => item.id === store.activeId) ?? UNSIGNED_SKIN_PRESETS[0])

    createEffect(() => {
      if (!ready()) return
      if (store.activeId !== active().id) setStore("activeId", active().id)
    })

    const setActive = (id: string) => {
      if (!all().some((item) => item.id === id)) return
      setStore("activeId", id)
    }

    const addCustom = (skin: UnsignedSkin) => {
      if (skin.source === "preset" || !validSkin(skin)) return false
      setStore("custom", (items) => [skin, ...items.filter((item) => item.id !== skin.id)].slice(0, CUSTOM_LIMIT))
      setStore("activeId", skin.id)
      return true
    }

    const removeCustom = (id: string) => {
      if (!store.custom.some((item) => item.id === id)) return
      setStore("custom", (items) => items.filter((item) => item.id !== id))
      if (store.activeId === id) setStore("activeId", UNSIGNED_SKIN_PRESETS[0].id)
    }

    const reset = () => setStore("activeId", UNSIGNED_SKIN_PRESETS[0].id)

    return {
      ready,
      presets: UNSIGNED_SKIN_PRESETS,
      custom: () => store.custom,
      all,
      active,
      activeId: () => store.activeId,
      setActive,
      addCustom,
      removeCustom,
      reset,
    }
  },
})

export function SkinBackgroundLayer(props: ParentProps) {
  const skin = useSkin()
  const background = createMemo(() => skinBackgroundStyle(skin.active()))

  createEffect(() => {
    if (typeof document === "undefined") return
    const enabled = skin.active().id !== "unsigned"
    document.documentElement.toggleAttribute("data-unsigned-skin-active", enabled)
  })

  onCleanup(() => {
    if (typeof document === "undefined") return
    document.documentElement.removeAttribute("data-unsigned-skin-active")
  })

  return (
    <>
      <div aria-hidden="true" class="unsigned-skin-layer" style={{ "background-image": background() }} />
      <div aria-hidden="true" class="unsigned-skin-scrim" />
      {props.children}
    </>
  )
}
