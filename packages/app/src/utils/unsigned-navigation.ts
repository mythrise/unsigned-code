const UNSIGNED_RETURN_PATH_KEY = "unsigned:return-path"

type LocationLike = Pick<Location, "pathname" | "search" | "hash">
type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">

export type UnsignedResourceSection = "models" | "console" | "docs" | "agents" | "keys" | "skins" | "api-switch"

export function unsignedReturnPath(location: LocationLike): string | undefined {
  const path = `${location.pathname}${location.search}${location.hash}`
  if (!isUnsignedReturnPath(path)) return
  return path
}

export function rememberUnsignedReturnPath(
  location: LocationLike = window.location,
  storage: StorageLike = window.sessionStorage,
) {
  const path = unsignedReturnPath(location)
  if (!path) return
  storage.setItem(UNSIGNED_RETURN_PATH_KEY, path)
}

export function openUnsignedResource(
  navigate: (href: string) => void,
  location: LocationLike,
  section: UnsignedResourceSection,
  storage: StorageLike = window.sessionStorage,
) {
  rememberUnsignedReturnPath(location, storage)
  navigate(`/unsigned/${section}`)
}

export function consumeUnsignedReturnPath(storage: StorageLike = window.sessionStorage): string {
  const path = storage.getItem(UNSIGNED_RETURN_PATH_KEY)
  storage.removeItem(UNSIGNED_RETURN_PATH_KEY)
  return isUnsignedReturnPath(path) ? path : "/"
}

export function isUnsignedReturnPath(path: string | null | undefined): path is string {
  if (!path?.startsWith("/") || path.startsWith("//")) return false
  if (path === "/unsigned" || path.startsWith("/unsigned/")) return false

  try {
    const url = new URL(path, "https://unsigned.local")
    return url.origin === "https://unsigned.local"
  } catch {
    return false
  }
}
