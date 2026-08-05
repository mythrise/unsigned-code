import { createSimpleContext } from "@opencode-ai/ui/context"
import type { AsyncStorage, SyncStorage } from "@solid-primitives/storage"
import type { Accessor } from "solid-js"
import type { DesktopMenuAction } from "../desktop-menu"
import { ServerConnection } from "./server"
import type { WslServersPlatform } from "../wsl/types"
import type { UpdaterPlatform } from "../updater"

type PickerPaths = string | string[] | null
type OpenDirectoryPickerOptions = { title?: string; multiple?: boolean }
type OpenAttachmentPickerOptions = {
  title?: string
  multiple?: boolean
  accept?: string[]
  extensions?: string[]
  defaultPath?: string
}
type SaveFilePickerOptions = { title?: string; defaultPath?: string }
type PlatformName = "web" | "desktop"
type DesktopOS = "macos" | "windows" | "linux"

export type FatalRendererErrorLog = {
  error: string
  url: string
  version?: string
  platform: PlatformName
  os?: DesktopOS
}

export type UnsignedQuotaLimit = {
  limitUSD: number | null
  usedUSD?: number
  resetAt?: string
}

export type UnsignedProjectQuota = {
  projectID: string
  projectName: string
  day: UnsignedQuotaLimit
  week: UnsignedQuotaLimit
  month: UnsignedQuotaLimit
}

export type UnsignedTokenSummary = {
  id: number
  name: string
  keyMask: string
  enabled: boolean
  internal: boolean
  createdAt?: string
  expiresAt?: string | null
  day: UnsignedQuotaLimit
  week: UnsignedQuotaLimit
  month: UnsignedQuotaLimit
  projects: UnsignedProjectQuota[]
}

export type UnsignedAccountState = {
  status: "signed-out" | "ready" | "unavailable"
  user?: {
    id: number
    username: string
    displayName?: string
  }
  internalToken?: UnsignedTokenSummary
  externalTokens: UnsignedTokenSummary[]
  message?: string
}

export type UnsignedTokenMutationInput = {
  name: string
  enabled: boolean
  expiresAt: string | null
  day: UnsignedQuotaLimit
  week: UnsignedQuotaLimit
  month: UnsignedQuotaLimit
  projects: UnsignedProjectQuota[]
}

export type ApiSwitchTarget = "codex" | "claude"
export type ApiSwitchModel = { id: string; name?: string }
export type ApiSwitchInput = { baseURL: string; apiKey: string; models: ApiSwitchModel[] }
export type ApiSwitchPreview = {
  target: ApiSwitchTarget
  path: string
  exists: boolean
  changed: boolean
  content: string
}

type PlatformBase = {
  /** App version */
  version?: string

  /** Open a URL in the default browser */
  openLink(url: string): void

  /** Open an unsigned account surface in an isolated desktop window. */
  openUnsignedPage?(page: "console" | "models" | "docs" | "keys"): Promise<void>

  /** Configure supported local CLI clients without exposing secrets to the renderer. */
  apiSwitch?: {
    preview(target: ApiSwitchTarget, input: ApiSwitchInput): Promise<ApiSwitchPreview>
    apply(target: ApiSwitchTarget, input: ApiSwitchInput): Promise<ApiSwitchPreview>
    restore(target: ApiSwitchTarget): Promise<void>
  }

  /** Launch the installed Ego Lite browser automation app when available. */
  openEgoBrowser?(): Promise<string>

  /** Read and refresh the signed-in unsigned account and its managed API keys. */
  unsignedAccountState?(): Promise<UnsignedAccountState>
  unsignedAccountRefresh?(): Promise<UnsignedAccountState>

  /** Manage additional API keys. Internal keys accept quota-only updates. */
  unsignedExternalKeyCreate?(input: UnsignedTokenMutationInput): Promise<UnsignedAccountState>
  unsignedExternalKeyUpdate?(id: number, input: UnsignedTokenMutationInput): Promise<UnsignedAccountState>
  unsignedExternalKeyDelete?(id: number): Promise<UnsignedAccountState>
  unsignedExternalKeyReveal?(id: number): Promise<string>

  /** Open a local path in a local app (desktop only) */
  openPath?(path: string, app?: string): Promise<void>

  /** Reveal a local path in the system file manager; false when the path does not exist (desktop only) */
  revealPath?(path: string): Promise<boolean>

  /** Restart the app  */
  restart(): Promise<void>

  /** Navigate back in history */
  back(): void

  /** Navigate forward in history */
  forward(): void

  /** Send a system notification (optional deep link) */
  notify(title: string, description?: string, href?: string): Promise<void>

  /** Open a native attachment picker and read selected files sequentially (desktop only) */
  openAttachmentPickerDialog?(
    opts: OpenAttachmentPickerOptions,
    onFile: (file: File) => Promise<unknown>,
  ): Promise<void>

  /** Resolve the native source path for a desktop File. */
  getPathForFile?(file: File): string

  /** Open a native save file picker dialog (desktop only) */
  saveFilePickerDialog?(opts?: SaveFilePickerOptions): Promise<string | null>

  /** Storage mechanism, defaults to localStorage */
  storage?: (name?: string) => SyncStorage | AsyncStorage

  /** Stable platform window identity for window-scoped persistence */
  windowID?: string

  /** Application-global desktop updater */
  updater?: UpdaterPlatform

  /** Fetch override */
  fetch?: typeof fetch

  /** Get the configured default server URL (platform-specific) */
  getDefaultServer?(): Promise<ServerConnection.Key | null>

  /** Set the default server URL to use on app startup (platform-specific) */
  setDefaultServer?(url: ServerConnection.Key | null): Promise<void> | void

  /** Configure a loopback HTTP proxy port for desktop network requests. */
  getProxyPort?(): Promise<number | null>
  setProxyPort?(port: number | null): Promise<number | null>

  /** Manage WSL sidecar servers (Electron on Windows only) */
  wslServers?: WslServersPlatform

  /** Get the preferred display backend (desktop only) */
  getDisplayBackend?(): Promise<DisplayBackend | null> | DisplayBackend | null

  /** Set the preferred display backend (desktop only) */
  setDisplayBackend?(backend: DisplayBackend): Promise<void>

  /** Parse markdown to HTML using native parser (desktop only, returns unprocessed code blocks) */
  parseMarkdown?(markdown: string): Promise<string>

  /** Webview zoom level (desktop only) */
  webviewZoom?: Accessor<number>

  /** Get whether native pinch/Ctrl-scroll zoom gestures are enabled (desktop only) */
  getPinchZoomEnabled?(): Promise<boolean> | boolean

  /** Allow native pinch/Ctrl-scroll zoom gestures (desktop only) */
  setPinchZoomEnabled?(enabled: boolean): Promise<void> | void

  /** Run a desktop-only menu action from the app chrome */
  runDesktopMenuAction?(action: DesktopMenuAction): Promise<void> | void

  /** Check if an editor app exists (desktop only) */
  checkAppExists?(appName: string): Promise<boolean>

  /** Read image from clipboard (desktop only) */
  readClipboardImage?(): Promise<File | null>

  /** Export collected diagnostic logs (desktop only) */
  exportDebugLogs?(): Promise<string>

  /** Force focus styles on interactive elements through desktop devtools (desktop only) */
  setForceFocus?(enabled: boolean): Promise<void>

  /** Record a fatal renderer error in platform logs (desktop only) */
  recordFatalRendererError?(error: FatalRendererErrorLog): Promise<void>
}

export type Platform = PlatformBase &
  (
    | { platform: "web"; os?: never }
    | {
        platform: "desktop"
        os?: DesktopOS
        openDirectoryPickerDialog(opts?: OpenDirectoryPickerOptions): Promise<PickerPaths>
      }
  )

export type DisplayBackend = "auto" | "wayland"

export const { use: usePlatform, provider: PlatformProvider } = createSimpleContext({
  name: "Platform",
  init: (props: { value: Platform }) => {
    return props.value
  },
})
