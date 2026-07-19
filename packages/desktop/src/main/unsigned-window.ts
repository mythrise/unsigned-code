import { BrowserWindow, shell } from "electron"
import { write as writeLog } from "./logging"
import {
  UNSIGNED_ORIGIN,
  UNSIGNED_PAGES,
  classifyUnsignedNavigation,
  type UnsignedPage,
} from "./unsigned-window-policy"
import { blockSessionDownloads } from "./session-download-policy"
import { safeErrorForLog, safeUrlForLog } from "./log-redaction"

export type { UnsignedPage } from "./unsigned-window-policy"

const windows = new Map<UnsignedPage, BrowserWindow>()

export function openUnsignedWindow(page: UnsignedPage, onAccountPageLoaded?: () => void) {
  const current = windows.get(page)
  if (current && !current.isDestroyed()) {
    if (current.isMinimized()) current.restore()
    current.show()
    current.focus()
    onAccountPageLoaded?.()
    return
  }

  const target = UNSIGNED_PAGES[page]
  let accountSyncTimer: ReturnType<typeof setTimeout> | undefined
  const syncAccount = () => {
    if (!onAccountPageLoaded) return
    if (accountSyncTimer) clearTimeout(accountSyncTimer)
    accountSyncTimer = setTimeout(onAccountPageLoaded, 250)
  }
  const win = new BrowserWindow({
    width: 1180,
    height: 780,
    minWidth: 880,
    minHeight: 600,
    show: false,
    autoHideMenuBar: true,
    title: target.title,
    backgroundColor: "#0a0a0b",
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

  windows.set(page, win)
  blockSessionDownloads(win.webContents.session)
  win.once("closed", () => {
    if (accountSyncTimer) clearTimeout(accountSyncTimer)
    if (windows.get(page) === win) windows.delete(page)
  })
  win.once("ready-to-show", () => win.show())
  win.webContents.on("did-finish-load", syncAccount)
  win.webContents.on("did-navigate", syncAccount)
  win.webContents.on("did-navigate-in-page", syncAccount)
  win.webContents.session.setDevicePermissionHandler(() => false)
  win.webContents.session.setPermissionCheckHandler(() => false)
  win.webContents.session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false))
  win.webContents.setWindowOpenHandler(({ url }) => {
    const target = classifyUnsignedNavigation(url)
    if (target.kind === "internal") loadUnsignedUrl(win, target.url)
    if (target.kind === "external") openExternal(target.url)
    return { action: "deny" }
  })
  const handleNavigation = (event: Electron.Event & { url: string; isMainFrame: boolean }) => {
    if (!event.isMainFrame) return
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
  loadUnsignedUrl(win, new URL(target.path, UNSIGNED_ORIGIN).href)
}

function loadUnsignedUrl(win: BrowserWindow, url: string) {
  void win.loadURL(url).catch((error) => {
    writeLog(
      "unsigned-window",
      "failed to load account page",
      { url: safeUrlForLog(url), error: safeErrorForLog(error, url) },
      "error",
    )
    if (!win.isDestroyed()) win.show()
  })
}

function openExternal(url: string) {
  void shell
    .openExternal(url)
    .catch((error) =>
      writeLog(
        "unsigned-window",
        "failed to open external URL",
        { url: safeUrlForLog(url), error: safeErrorForLog(error, url) },
        "error",
      ),
    )
}
