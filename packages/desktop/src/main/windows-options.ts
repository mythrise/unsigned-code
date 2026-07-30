import type { TitlebarTheme } from "../preload/types"

export const WINDOWS_TITLEBAR_HEIGHT = 40

export function titlebarOverlay(theme: Partial<TitlebarTheme> = {}, zoom = 1, systemMode: "dark" | "light" = "dark") {
  const mode = theme.mode ?? systemMode
  return {
    color: "#00000000",
    symbolColor: mode === "dark" ? "white" : "black",
    height: Math.max(WINDOWS_TITLEBAR_HEIGHT, Math.round(WINDOWS_TITLEBAR_HEIGHT * zoom)),
  }
}

export function nativeWindowFrameOptions(platform: NodeJS.Platform, mode: "dark" | "light") {
  if (platform === "darwin") {
    return {
      titleBarStyle: "hidden" as const,
      trafficLightPosition: { x: 14, y: 14 },
    }
  }

  if (platform === "win32") {
    return {
      frame: false,
      titleBarStyle: "hidden" as const,
      titleBarOverlay: titlebarOverlay({ mode }, 1, mode),
    }
  }

  return {}
}
