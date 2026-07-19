export const SKIN_MAX_INPUT_BYTES = 50 * 1024 * 1024
export const SKIN_MAX_DATA_URL_BYTES = 4 * 1024 * 1024
export const SKIN_MAX_EDGE = 16_384
export const SKIN_MAX_PIXELS = 50_000_000

const SUPPORTED_MIME = new Set(["image/png", "image/jpeg", "image/webp"])
// Accept both padded and unpadded RFC 4648 base64, while rejecting misplaced
// padding (for example `AAAA==`) before the value is persisted or sent.
const BASE64_PATTERN = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}(?:==)?|[A-Za-z0-9+/]{3}=?){0,1}$/

export function skinMimeFromName(name: string) {
  const lower = name.toLowerCase()
  if (lower.endsWith(".png")) return "image/png"
  if (lower.endsWith(".webp")) return "image/webp"
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg"
  return undefined
}

export function isSupportedSkinMime(mime: string | undefined, name = "") {
  const declared = mime?.toLowerCase()
  // Some desktop pickers report an empty or generic octet-stream MIME; in
  // that case the extension is a useful fallback.  An explicit unsupported
  // MIME (for example image/svg+xml) must not be rescued by a misleading file
  // extension.
  if (declared && declared !== "application/octet-stream") return SUPPORTED_MIME.has(declared)
  return SUPPORTED_MIME.has(skinMimeFromName(name) ?? "")
}

export function validateSkinFile(file: Pick<File, "size" | "type" | "name">) {
  if (!isSupportedSkinMime(file.type, file.name)) return "仅支持 PNG、JPEG 或 WebP 图片。"
  if (file.size <= 0) return "图片文件为空。"
  if (file.size > SKIN_MAX_INPUT_BYTES) return "图片不能超过 50 MB。"
  return undefined
}

function imageDataUrl(file: Blob, mime: string) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error("读取皮肤图片失败。"))
    reader.onload = () => {
      const value = reader.result
      if (typeof value !== "string") return reject(new Error("无法读取皮肤图片。"))
      resolve(value.startsWith("data:") ? value : `data:${mime};base64,${value}`)
    }
    reader.readAsDataURL(file)
  })
}

function loadImage(dataUrl: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error("无法解析皮肤图片。"))
    image.src = dataUrl
  })
}

/**
 * Re-encodes user images before persisting or sending them to the image model.
 * This strips EXIF/embedded payloads and keeps the desktop store bounded.
 */
export async function normalizeSkinImage(file: File): Promise<string> {
  const error = validateSkinFile(file)
  if (error) throw new Error(error)

  const mime = skinMimeFromName(file.name) ?? (file.type || "image/png")
  const source = await imageDataUrl(file, mime)
  const image = await loadImage(source)
  const width = image.naturalWidth || image.width
  const height = image.naturalHeight || image.height
  if (!width || !height) throw new Error("皮肤图片缺少有效尺寸。")
  if (width > SKIN_MAX_EDGE || height > SKIN_MAX_EDGE || width * height > SKIN_MAX_PIXELS) {
    throw new Error("皮肤图片尺寸过大，请先压缩到 16384 边以内。")
  }

  const scale = Math.min(1, 2560 / width, 1440 / height)
  const canvas = document.createElement("canvas")
  canvas.width = Math.max(1, Math.round(width * scale))
  canvas.height = Math.max(1, Math.round(height * scale))
  const context = canvas.getContext("2d")
  if (!context) throw new Error("当前环境无法处理皮肤图片。")
  context.drawImage(image, 0, 0, canvas.width, canvas.height)

  const output = canvas.toDataURL("image/jpeg", 0.84)
  if (!dataUrlParts(output) || output.length > SKIN_MAX_DATA_URL_BYTES) {
    throw new Error("处理后的皮肤图片仍然过大，请换一张图片。")
  }
  return output
}

export function dataUrlParts(value: string): { mediaType: string; base64: string } | undefined {
  if (value.length > SKIN_MAX_DATA_URL_BYTES) return undefined
  const match = value.match(/^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=]+)$/)
  if (!match) return undefined
  const base64 = match[2]
  // Keep padding at the end and reject impossible base64 lengths.  Besides
  // making the payload predictable for the server, this prevents arbitrary
  // strings from being persisted as if they were image data.
  if (base64.length < 2 || !BASE64_PATTERN.test(base64)) return undefined
  return { mediaType: match[1] === "image/jpg" ? "image/jpeg" : match[1], base64 }
}
