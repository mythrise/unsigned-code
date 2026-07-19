export function shouldPersistDesktopRoute(value: string | null | undefined): value is string {
  if (!value?.startsWith("/") || value.startsWith("//")) return false
  const pathname = value.split(/[?#]/, 1)[0]
  if (pathname === "/unsigned" || pathname.startsWith("/unsigned/")) return false
  return true
}

export function resolveDesktopLastActiveUrl(value: string | null | undefined) {
  return shouldPersistDesktopRoute(value) ? value : "/"
}
