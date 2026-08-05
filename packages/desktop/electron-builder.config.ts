import { execFile } from "node:child_process"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { promisify } from "node:util"

import type { Configuration } from "electron-builder"

const execFileAsync = promisify(execFile)
const packageDir = path.dirname(fileURLToPath(import.meta.url))
const rootDir = path.resolve(packageDir, "../..")
const signScript = path.join(rootDir, "script", "sign-windows.ps1")

async function signWindows(configuration: { path: string }) {
  if (process.platform !== "win32") return
  if (process.env.GITHUB_ACTIONS !== "true") return

  await execFileAsync(
    "pwsh",
    ["-NoLogo", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", signScript, configuration.path],
    { cwd: rootDir },
  )
}

const channel = (() => {
  const raw = process.env.OPENCODE_CHANNEL
  if (raw === "dev" || raw === "beta" || raw === "prod") return raw
  return "dev"
})()

const APP_IDS = {
  dev: "io.unsigned.desktop.dev",
  beta: "io.unsigned.desktop.beta",
  prod: "io.unsigned.desktop",
} as const

const getBase = (appId: string): Configuration => ({
  artifactName: "unassigned-code-${os}-${arch}.${ext}",
  directories: {
    output: "dist",
    buildResources: "resources",
  },
  // Linux launchers are .desktop files, so this is the desktop file name,
  // not just the app id. Each channel uses a matching "<app-id>.desktop"
  // launcher filename.
  // https://developer.gnome.org/documentation/guidelines/maintainer/integrating.html
  // https://www.electron.build/docs/linux/
  extraMetadata: {
    desktopName: `${appId}.desktop`,
  },
  files: ["out/**/*", "resources/**/*", "!resources/installer.nsh"],
  extraResources: [{ from: "resources/icons", to: "icons" }],
  mac: {
    category: "public.app-category.developer-tools",
    icon: `resources/icons/icon.icns`,
    hardenedRuntime: true,
    gatekeeperAssess: false,
    entitlements: "resources/entitlements.plist",
    entitlementsInherit: "resources/entitlements.plist",
    notarize: true,
    target: ["dmg", "zip"],
  },
  dmg: {
    sign: true,
  },
  protocols: {
    name: "unassigned code",
    schemes: ["unsigned"],
  },
  win: {
    icon: `resources/icons/icon.ico`,
    signtoolOptions: {
      sign: signWindows,
    },
    target: ["nsis"],
    verifyUpdateCodeSignature: false,
  },
  nsis: {
    oneClick: false,
    perMachine: false,
    // installer.nsh provides a parent-directory picker and always installs into
    // its "unassigned" child directory.
    allowToChangeInstallationDirectory: false,
    include: "installer.nsh",
    createDesktopShortcut: true,
    createStartMenuShortcut: true,
    installerIcon: `resources/icons/icon.ico`,
  },
  linux: {
    icon: `resources/icons`,
    category: "Development",
    executableName: appId,
    desktop: {
      entry: {
        // Match the installed .desktop file and hicolor icon basename so
        // Linux shells can associate the running Electron window with its launcher.
        StartupWMClass: appId,
      },
    },
    target: ["AppImage", "deb", "rpm"],
  },
})

function getConfig() {
  const appId = APP_IDS[channel]
  const base = getBase(appId)

  switch (channel) {
    case "dev": {
      return {
        ...base,
        appId,
        productName: "unassigned code Dev",
        rpm: { packageName: "unsigned-code-dev" },
      }
    }
    case "beta": {
      return {
        ...base,
        appId,
        productName: "unassigned code Beta",
        protocols: { name: "unassigned code Beta", schemes: ["unsigned"] },
        publish: { provider: "github", owner: "mythrise", repo: "unsigned-code", channel: "latest" },
        rpm: { packageName: "unsigned-code-beta" },
      }
    }
    case "prod": {
      return {
        ...base,
        appId,
        productName: "unassigned code",
        protocols: { name: "unassigned code", schemes: ["unsigned"] },
        publish: { provider: "github", owner: "mythrise", repo: "unsigned-code", channel: "latest" },
        rpm: { packageName: "unsigned-code" },
      }
    }
  }
}

export default getConfig()
