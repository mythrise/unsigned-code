import { execFile } from "node:child_process"
import { stat } from "node:fs/promises"
import { basename } from "node:path"
import { app, BrowserWindow, Notification, clipboard, dialog, ipcMain, shell } from "electron"
import type { IpcMainEvent, IpcMainInvokeEvent } from "electron"
import type { DesktopMenuAction } from "@opencode-ai/app/desktop-menu"

import type { FatalRendererError, ServerReadyData, TitlebarTheme } from "../preload/types"
import { authorizeOpenLink, isTrustedRendererUrl, resolveRendererDevUrl } from "./navigation-policy"
import { runDesktopMenuAction } from "./desktop-menu-actions"
import { setForceFocus } from "./debug"
import { assertAttachmentBudget, createPickedFileAuthorizations } from "./attachment-picker"
import { getStore, removeStoreFileIfEmpty } from "./store"
import { getPinchZoomEnabled, getWindowID, setPinchZoomEnabled, setTitlebar, updateTitlebar } from "./windows"
import type { UpdaterController } from "./updater-controller"
import { createUpdaterSubscriptions } from "./updater-subscriptions"
import { openUnsignedWindow } from "./unsigned-window"
import { isUnsignedPage } from "./unsigned-window-policy"
import type { UnsignedAccountState, UnsignedTokenMutationInput } from "../shared/unsigned-account"
import { ApiSwitchService, type ApiSwitchInput, type ApiSwitchTarget } from "./api-switch/service"
import { UNSIGNED_BASE_URL } from "./unsigned-provider"

const pickerFilters = (ext?: string[]) => {
  if (!ext || ext.length === 0) return undefined
  return [{ name: "Files", extensions: ext }]
}

const pickedFiles = createPickedFileAuthorizations()

type Deps = {
  killSidecar: () => Promise<void> | void
  relaunch: () => void
  awaitInitialization: () => Promise<ServerReadyData>
  consumeInitialDeepLinks: () => Promise<string[]> | string[]
  getDefaultServerUrl: () => Promise<string | null> | string | null
  setDefaultServerUrl: (url: string | null) => Promise<void> | void
  getProxyPort: () => Promise<number | null> | number | null
  setProxyPort: (port: number | null) => Promise<number | null> | number | null
  isFirstLaunchOnboardingPending: () => Promise<boolean> | boolean
  finishFirstLaunchOnboarding: (createDefaultProject: boolean) => Promise<string | null> | string | null
  isOldLayoutEligible: () => Promise<boolean> | boolean
  getDisplayBackend: () => Promise<string | null>
  setDisplayBackend: (backend: string | null) => Promise<void> | void
  parseMarkdown: (markdown: string) => Promise<string> | string
  checkAppExists: (appName: string) => Promise<boolean> | boolean
  resolveAppPath: (appName: string) => Promise<string | null>
  updater: UpdaterController
  showUpdater: () => Promise<void> | void
  setBackgroundColor: (color: string) => void
  exportDebugLogs: () => Promise<string>
  recordFatalRendererError: (error: FatalRendererError) => Promise<void> | void
  unsignedAccount: {
    state: () => UnsignedAccountState
    refresh: () => Promise<UnsignedAccountState>
    create: (input: UnsignedTokenMutationInput) => Promise<UnsignedAccountState>
    update: (id: number, input: UnsignedTokenMutationInput) => Promise<UnsignedAccountState>
    delete: (id: number) => Promise<UnsignedAccountState>
    reveal: (id: number) => Promise<string>
  }
  apiSwitch: ApiSwitchService
}

export function registerIpcHandlers(deps: Deps) {
  const updaterSubscriptions = createUpdaterSubscriptions()
  app.once("will-quit", updaterSubscriptions.clear)

  ipcMain.handle("kill-sidecar", () => deps.killSidecar())
  ipcMain.handle("await-initialization", () => deps.awaitInitialization())
  ipcMain.handle("consume-initial-deep-links", () => deps.consumeInitialDeepLinks())
  ipcMain.handle("get-default-server-url", () => deps.getDefaultServerUrl())
  ipcMain.handle("set-default-server-url", (_event: IpcMainInvokeEvent, url: string | null) =>
    deps.setDefaultServerUrl(url),
  )
  ipcMain.handle("get-proxy-port", () => deps.getProxyPort())
  ipcMain.handle("set-proxy-port", (_event: IpcMainInvokeEvent, port: number | null) => deps.setProxyPort(port))
  ipcMain.handle("is-first-launch-onboarding-pending", () => deps.isFirstLaunchOnboardingPending())
  ipcMain.handle("finish-first-launch-onboarding", (_event: IpcMainInvokeEvent, createDefaultProject: boolean) =>
    deps.finishFirstLaunchOnboarding(createDefaultProject),
  )
  ipcMain.handle("is-old-layout-eligible", () => deps.isOldLayoutEligible())
  ipcMain.handle("get-display-backend", () => deps.getDisplayBackend())
  ipcMain.handle("set-display-backend", (_event: IpcMainInvokeEvent, backend: string | null) =>
    deps.setDisplayBackend(backend),
  )
  ipcMain.handle("parse-markdown", (_event: IpcMainInvokeEvent, markdown: string) => deps.parseMarkdown(markdown))
  ipcMain.handle("check-app-exists", (_event: IpcMainInvokeEvent, appName: string) => deps.checkAppExists(appName))
  ipcMain.handle("resolve-app-path", (_event: IpcMainInvokeEvent, appName: string) => deps.resolveAppPath(appName))
  ipcMain.handle("updater-subscribe", (event) => {
    const id = event.sender.id
    updaterSubscriptions.set(
      id,
      deps.updater.subscribe((state) => {
        if (event.sender.isDestroyed()) return updaterSubscriptions.delete(id)
        event.sender.send("updater-state", state)
      }),
    )
    event.sender.once("destroyed", () => updaterSubscriptions.delete(id))
  })
  ipcMain.handle("updater-unsubscribe", (event) => updaterSubscriptions.delete(event.sender.id))
  ipcMain.handle("updater-check", () => deps.updater.check())
  ipcMain.handle("updater-install", () => deps.updater.install())
  ipcMain.handle("set-background-color", (_event: IpcMainInvokeEvent, color: string) => deps.setBackgroundColor(color))
  ipcMain.handle("export-debug-logs", () => deps.exportDebugLogs())
  ipcMain.handle("set-force-focus", (event: IpcMainInvokeEvent, enabled: boolean) =>
    setForceFocus(event.sender, enabled),
  )
  ipcMain.handle("record-fatal-renderer-error", (_event: IpcMainInvokeEvent, error: FatalRendererError) =>
    deps.recordFatalRendererError(error),
  )
  ipcMain.handle("store-get", (_event: IpcMainInvokeEvent, name: string, key: string) => {
    try {
      const store = getStore(name)
      const value = store.get(key)
      if (value === undefined || value === null) return null
      return typeof value === "string" ? value : JSON.stringify(value)
    } catch {
      return null
    }
  })
  ipcMain.handle("store-set", (_event: IpcMainInvokeEvent, name: string, key: string, value: string) => {
    getStore(name).set(key, value)
  })
  ipcMain.handle("store-delete", (_event: IpcMainInvokeEvent, name: string, key: string) => {
    getStore(name).delete(key)
    void removeStoreFileIfEmpty(name)
  })
  ipcMain.handle("store-clear", (_event: IpcMainInvokeEvent, name: string) => {
    getStore(name).clear()
    void removeStoreFileIfEmpty(name)
  })
  ipcMain.handle("store-keys", (_event: IpcMainInvokeEvent, name: string) => {
    const store = getStore(name)
    return Object.keys(store.store)
  })
  ipcMain.handle("store-length", (_event: IpcMainInvokeEvent, name: string) => {
    const store = getStore(name)
    return Object.keys(store.store).length
  })

  ipcMain.handle(
    "open-directory-picker",
    async (_event: IpcMainInvokeEvent, opts?: { multiple?: boolean; title?: string; defaultPath?: string }) => {
      const result = await dialog.showOpenDialog({
        properties: ["openDirectory", ...(opts?.multiple ? ["multiSelections" as const] : []), "createDirectory"],
        title: opts?.title ?? "Choose a folder",
        defaultPath: opts?.defaultPath,
      })
      if (result.canceled) return null
      return opts?.multiple ? result.filePaths : result.filePaths[0]
    },
  )

  ipcMain.handle(
    "open-file-picker",
    async (
      event: IpcMainInvokeEvent,
      opts?: { multiple?: boolean; title?: string; defaultPath?: string; extensions?: string[] },
    ) => {
      const result = await dialog.showOpenDialog({
        properties: ["openFile", ...(opts?.multiple ? ["multiSelections" as const] : [])],
        title: opts?.title ?? "Choose a file",
        defaultPath: opts?.defaultPath,
        filters: pickerFilters(opts?.extensions),
      })
      if (result.canceled) return null
      const files = await Promise.all(
        result.filePaths.map(async (filePath) => ({
          path: filePath,
          name: basename(filePath),
          size: (await stat(filePath)).size,
        })),
      )
      assertAttachmentBudget(files)
      const token = pickedFiles.add(event.sender.id, result.filePaths)
      return { token, files }
    },
  )

  ipcMain.handle("read-picked-file", async (event: IpcMainInvokeEvent, token: string, filePath: string) => {
    return pickedFiles.read(event.sender.id, token, filePath)
  })

  ipcMain.handle("release-picked-files", (event: IpcMainInvokeEvent, token: string) => {
    pickedFiles.release(event.sender.id, token)
  })

  ipcMain.handle(
    "save-file-picker",
    async (_event: IpcMainInvokeEvent, opts?: { title?: string; defaultPath?: string }) => {
      const result = await dialog.showSaveDialog({
        title: opts?.title ?? "Save file",
        defaultPath: opts?.defaultPath,
      })
      if (result.canceled) return null
      return result.filePath ?? null
    },
  )

  ipcMain.on("open-link", (event: IpcMainEvent, value: unknown) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    const senderFrame = event.senderFrame
    const url = authorizeOpenLink(
      {
        target: value,
        frameUrl: senderFrame?.url,
        isMainFrame: Boolean(senderFrame && senderFrame.frameTreeNodeId === event.sender.mainFrame.frameTreeNodeId),
        hasRegisteredWindow: Boolean(win && getWindowID(win)),
      },
      resolveRendererDevUrl(app.isPackaged),
    )
    if (!url) return
    void shell.openExternal(url)
  })

  ipcMain.handle("open-unsigned-page", (_event: IpcMainInvokeEvent, page: unknown) => {
    if (!isUnsignedPage(page)) throw new Error("Invalid unsigned page")
    openUnsignedWindow(page, () => void deps.unsignedAccount.refresh())
  })
  ipcMain.handle("unsigned-account-state", () => deps.unsignedAccount.refresh())
  ipcMain.handle("unsigned-account-refresh", () => deps.unsignedAccount.refresh())
  ipcMain.handle("unsigned-external-key-create", (_event: IpcMainInvokeEvent, input: UnsignedTokenMutationInput) =>
    deps.unsignedAccount.create(input),
  )
  ipcMain.handle(
    "unsigned-external-key-update",
    (_event: IpcMainInvokeEvent, id: number, input: UnsignedTokenMutationInput) => {
      assertTokenID(id)
      return deps.unsignedAccount.update(id, input)
    },
  )
  ipcMain.handle("unsigned-external-key-delete", (_event: IpcMainInvokeEvent, id: number) => {
    assertTokenID(id)
    return deps.unsignedAccount.delete(id)
  })
  ipcMain.handle("unsigned-external-key-reveal", (_event: IpcMainInvokeEvent, id: number) => {
    assertTokenID(id)
    return deps.unsignedAccount.reveal(id)
  })
  ipcMain.handle("api-switch-preview", (event: IpcMainInvokeEvent, target: ApiSwitchTarget, input: ApiSwitchInput) =>
    deps.apiSwitch.preview(assertApiSwitchTarget(assertMainFrameSender(event), target), assertApiSwitchInput(input)),
  )
  ipcMain.handle("api-switch-apply", (event: IpcMainInvokeEvent, target: ApiSwitchTarget, input: ApiSwitchInput) =>
    deps.apiSwitch.apply(assertApiSwitchTarget(assertMainFrameSender(event), target), assertApiSwitchInput(input)),
  )
  ipcMain.handle("api-switch-restore", (event: IpcMainInvokeEvent, target: ApiSwitchTarget) =>
    deps.apiSwitch.restore(assertApiSwitchTarget(assertMainFrameSender(event), target)),
  )
  ipcMain.handle("open-ego-browser", (event: IpcMainInvokeEvent) => {
    assertMainFrameSender(event)
    return openEgoBrowser()
  })

  ipcMain.handle("open-path", async (_event: IpcMainInvokeEvent, path: string, app?: string) => {
    if (!app) return shell.openPath(path)
    await new Promise<void>((resolve, reject) => {
      const [cmd, args] =
        process.platform === "darwin" ? (["open", ["-a", app, path]] as const) : ([app, [path]] as const)
      execFile(cmd, args, (err) => (err ? reject(err) : resolve()))
    })
  })

  ipcMain.handle("reveal-path", async (_event: IpcMainInvokeEvent, path: string) => {
    const exists = await stat(path).then(
      () => true,
      () => false,
    )
    if (!exists) return false
    shell.showItemInFolder(path)
    return true
  })

  ipcMain.handle("read-clipboard-image", () => {
    const image = clipboard.readImage()
    if (image.isEmpty()) return null
    const buffer = image.toPNG().buffer
    const size = image.getSize()
    return { buffer, width: size.width, height: size.height }
  })

  ipcMain.on("show-notification", (_event: IpcMainEvent, title: string, body?: string) => {
    new Notification({ title, body }).show()
  })

  ipcMain.handle("get-window-count", () => BrowserWindow.getAllWindows().length)

  ipcMain.handle("get-window-id", (event: IpcMainInvokeEvent) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    if (!win) throw new Error("Window not found")
    const id = getWindowID(win)
    if (!id) throw new Error("Window ID not found")
    return id
  })

  ipcMain.handle("get-window-focused", (event: IpcMainInvokeEvent) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    return win?.isFocused() ?? false
  })

  ipcMain.handle("set-window-focus", (event: IpcMainInvokeEvent) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    win?.focus()
  })

  ipcMain.handle("show-window", (event: IpcMainInvokeEvent) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    win?.show()
  })

  ipcMain.on("relaunch", () => {
    deps.relaunch()
  })

  ipcMain.handle("get-zoom-factor", (event: IpcMainInvokeEvent) => event.sender.getZoomFactor())
  ipcMain.handle("set-zoom-factor", (event: IpcMainInvokeEvent, factor: number) => {
    event.sender.setZoomFactor(factor)
    const win = BrowserWindow.fromWebContents(event.sender)
    if (!win) return
    updateTitlebar(win)
  })
  ipcMain.handle("get-pinch-zoom-enabled", () => getPinchZoomEnabled())
  ipcMain.handle("set-pinch-zoom-enabled", (_event: IpcMainInvokeEvent, enabled: boolean) => {
    setPinchZoomEnabled(enabled)
  })
  ipcMain.handle("set-titlebar", (event: IpcMainInvokeEvent, theme: TitlebarTheme) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    if (!win) return
    setTitlebar(win, theme)
  })
  ipcMain.handle("run-desktop-menu-action", (event: IpcMainInvokeEvent, action: DesktopMenuAction) => {
    runDesktopMenuAction(BrowserWindow.fromWebContents(event.sender), action, {
      checkForUpdates: () => void deps.showUpdater(),
      relaunch: deps.relaunch,
    })
  })
}

async function openEgoBrowser() {
  const result = process.platform === "darwin" ? await shell.openPath("/Applications/ego lite.app") : await shell.openExternal("https://github.com/citrolabs/ego-lite")
  if (result) throw new Error(result)
  return process.platform === "darwin" ? "Ego Lite 已启动" : "已打开 Ego Lite 项目页"
}

function assertTokenID(id: number) {
  if (!Number.isInteger(id) || id <= 0) throw new Error("Invalid API Key ID")
}

function assertMainFrameSender(event: IpcMainInvokeEvent): true {
  const frame = event.senderFrame
  const win = BrowserWindow.fromWebContents(event.sender)
  const isMainFrame = Boolean(frame && frame.frameTreeNodeId === event.sender.mainFrame.frameTreeNodeId)
  if (!win || !getWindowID(win) || !frame || !isMainFrame || !isTrustedRendererUrl(frame.url, resolveRendererDevUrl(app.isPackaged))) {
    throw new Error("拒绝来自非受信渲染层的 API 配置请求")
  }
  return true
}

function assertApiSwitchTarget(_trusted: true, value: unknown): ApiSwitchTarget {
  if (value === "codex" || value === "claude") return value
  throw new Error("不支持的 API 配置目标")
}

function assertApiSwitchInput(value: unknown): ApiSwitchInput {
  if (!value || typeof value !== "object") throw new Error("无效的 API 配置")
  const input = value as Partial<ApiSwitchInput>
  if (typeof input.baseURL !== "string" || typeof input.apiKey !== "string" || !Array.isArray(input.models)) {
    throw new Error("API 配置缺少地址、密钥或模型")
  }
  if (input.baseURL !== UNSIGNED_BASE_URL) throw new Error("API 配置地址必须是 unassigned 中转站")
  if (input.apiKey.trim().length < 1 || input.apiKey.length > 512) throw new Error("API Key 长度无效")
  if (input.baseURL.length > 512) throw new Error("API 地址过长")
  if (input.models.length === 0 || input.models.length > 500) throw new Error("模型数量超出范围")
  return {
    baseURL: input.baseURL,
    apiKey: input.apiKey,
    models: input.models.map((model) => {
      if (!model || typeof model !== "object" || typeof model.id !== "string") throw new Error("无效的模型")
      if (model.id.length > 160 || (typeof model.name === "string" && model.name.length > 200)) throw new Error("模型字段过长")
      return { id: model.id, name: typeof model.name === "string" ? model.name : undefined }
    }),
  }
}

export function sendMenuCommand(win: BrowserWindow, id: string) {
  win.webContents.send("menu-command", id)
}

export function sendDeepLinks(win: BrowserWindow, urls: string[]) {
  win.webContents.send("deep-link", urls)
}
