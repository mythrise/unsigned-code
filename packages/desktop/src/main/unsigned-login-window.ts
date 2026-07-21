import { BrowserWindow, shell } from "electron"
import type { UnsignedAccountState } from "../shared/unsigned-account"
import { safeErrorForLog, safeTextForLog, safeUrlForLog } from "./log-redaction"
import { write as writeLog } from "./logging"
import { blockSessionDownloads } from "./session-download-policy"
import {
  UNSIGNED_LOGIN_URL,
  isAbortedNavigationError,
  parseUnsignedLoginAction,
  unsignedLoginBrandScript,
  unsignedLoginFallbackHTML,
} from "./unsigned-login-window-policy"
import { classifyUnsignedNavigation } from "./unsigned-window-policy"

type UnsignedLoginWindowOptions = {
  state: UnsignedAccountState
  getProxyPort: () => number | null
  setProxyPort: (port: number | null) => number | null
  resolveAccount: () => Promise<UnsignedAccountState>
  relaunch: () => void
  onClosed: () => void
}

type LoginMode = "loading" | "remote" | "offline"

let loginWindow: BrowserWindow | undefined
let options: UnsignedLoginWindowOptions | undefined
let mode: LoginMode = "loading"
let accountSyncTimer: ReturnType<typeof setTimeout> | undefined
let closingForSuccess = false

export function showUnsignedLoginWindow(next: UnsignedLoginWindowOptions) {
  options = next
  const win = loginWindow && !loginWindow.isDestroyed() ? loginWindow : createUnsignedLoginWindow()

  if (next.state.status === "unavailable") {
    showOffline(win, next.state.message ?? connectionErrorMessage())
  } else if (!isUnsignedRemoteURL(win.webContents.getURL())) {
    loadRemote(win)
  }

  if (win.isMinimized()) win.restore()
  win.show()
  win.focus()
  return win
}

export function closeUnsignedLoginWindow() {
  const win = loginWindow
  if (!win || win.isDestroyed()) return
  closingForSuccess = true
  win.close()
}

function createUnsignedLoginWindow() {
  const win = new BrowserWindow({
    width: 1100,
    height: 760,
    minWidth: 820,
    minHeight: 600,
    show: false,
    autoHideMenuBar: true,
    title: "登录 unansigned code",
    backgroundColor: "#060607",
    webPreferences: {
      partition: "persist:unsigned-account",
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      webviewTag: false,
      safeDialogs: true,
      navigateOnDragDrop: false,
    },
  })

  loginWindow = win
  closingForSuccess = false
  blockSessionDownloads(win.webContents.session)
  win.webContents.session.setDevicePermissionHandler(() => false)
  win.webContents.session.setPermissionCheckHandler(() => false)
  win.webContents.session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false))

  const scheduleAccountSync = () => {
    if (!isUnsignedRemoteURL(win.webContents.getURL())) return
    mode = "remote"
    if (accountSyncTimer) clearTimeout(accountSyncTimer)
    accountSyncTimer = setTimeout(() => void options?.resolveAccount(), 250)
  }
  const syncRemotePage = () => {
    const url = win.webContents.getURL()
    if (!isUnsignedRemoteURL(url)) return
    void win.webContents.executeJavaScript(unsignedLoginBrandScript()).catch((error) => {
      if (win.isDestroyed()) return
      writeLog(
        "unsigned-login",
        "failed to apply login window branding",
        { url: safeUrlForLog(url), error: safeErrorForLog(error, url) },
        "error",
      )
    })
    scheduleAccountSync()
  }

  win.webContents.on("did-finish-load", syncRemotePage)
  win.webContents.on("did-navigate", scheduleAccountSync)
  win.webContents.on("did-navigate-in-page", syncRemotePage)
  win.webContents.on("did-fail-load", (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
    if (!isMainFrame || errorCode === -3 || mode === "offline") return
    writeLog(
      "unsigned-login",
      "failed to load login page",
      {
        url: safeUrlForLog(validatedURL),
        errorCode,
        errorDescription: safeTextForLog(errorDescription),
      },
      "error",
    )
    showOffline(win, connectionErrorMessage(`${errorCode} ${errorDescription}`))
  })

  win.webContents.setWindowOpenHandler(({ url }) => {
    const target = classifyUnsignedNavigation(url)
    if (target.kind === "internal") void win.loadURL(target.url)
    if (target.kind === "external") openExternal(target.url)
    return { action: "deny" }
  })

  const handleNavigation = (event: Electron.Event & { url: string; isMainFrame: boolean }) => {
    if (!event.isMainFrame) return

    const action = mode === "offline" ? parseUnsignedLoginAction(event.url) : undefined
    if (action) {
      event.preventDefault()
      handleOfflineAction(win, action)
      return
    }

    const target = classifyUnsignedNavigation(event.url)
    if (target.kind === "internal") return
    event.preventDefault()
    if (target.kind === "external") openExternal(target.url)
  }

  win.webContents.on("will-navigate", handleNavigation)
  win.webContents.on("will-redirect", handleNavigation)
  win.webContents.on("will-attach-webview", (event) => event.preventDefault())
  win.webContents.on("will-prevent-unload", (event) => event.preventDefault())
  win.webContents.on("content-bounds-updated", (event) => event.preventDefault())
  win.once("ready-to-show", () => win.show())
  win.once("closed", () => {
    const onClosed = options?.onClosed
    if (accountSyncTimer) clearTimeout(accountSyncTimer)
    accountSyncTimer = undefined
    loginWindow = undefined
    options = undefined
    mode = "loading"
    const notify = !closingForSuccess
    closingForSuccess = false
    if (notify) onClosed?.()
  })
  return win
}

function handleOfflineAction(win: BrowserWindow, action: ReturnType<typeof parseUnsignedLoginAction>) {
  if (!action || !options) return
  if (action.type === "retry") {
    mode = "loading"
    void options.resolveAccount().catch((error) => {
      showOffline(win, connectionErrorMessage(error instanceof Error ? error.message : String(error)))
    })
    return
  }

  try {
    options.setProxyPort(action.type === "save-proxy" ? action.port : null)
    showOffline(
      win,
      action.type === "save-proxy"
        ? "代理端口已保存，正在重启 unansigned code…"
        : "代理已清除，正在重启 unansigned code…",
    )
    options.relaunch()
  } catch (error) {
    showOffline(win, error instanceof Error ? error.message : String(error))
  }
}

function loadRemote(win: BrowserWindow) {
  mode = "loading"
  void win.loadURL(UNSIGNED_LOGIN_URL).catch((error) => {
    if (isAbortedNavigationError(error)) return
    writeLog(
      "unsigned-login",
      "failed to open login page",
      { url: safeUrlForLog(UNSIGNED_LOGIN_URL), error: safeErrorForLog(error, UNSIGNED_LOGIN_URL) },
      "error",
    )
    if (!win.isDestroyed())
      showOffline(win, connectionErrorMessage(error instanceof Error ? error.message : String(error)))
  })
}

function showOffline(win: BrowserWindow, message: string) {
  if (win.isDestroyed()) return
  mode = "offline"
  const html = unsignedLoginFallbackHTML({ message, proxyPort: options?.getProxyPort() ?? null })
  void win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`).catch((error) => {
    if (isAbortedNavigationError(error)) return
    writeLog("unsigned-login", "failed to render recovery page", { error: safeErrorForLog(error) }, "error")
  })
  win.show()
}

function isUnsignedRemoteURL(value: string) {
  return classifyUnsignedNavigation(value).kind === "internal"
}

function connectionErrorMessage(detail?: string) {
  const suffix = detail ? `（${detail}）` : ""
  return `无法连接 unansigned 中转站。请检查网络，或设置本机梯子的 HTTP 转发端口后重试。${suffix}`
}

function openExternal(url: string) {
  void shell
    .openExternal(url)
    .catch((error) =>
      writeLog(
        "unsigned-login",
        "failed to open external URL",
        { url: safeUrlForLog(url), error: safeErrorForLog(error, url) },
        "error",
      ),
    )
}
