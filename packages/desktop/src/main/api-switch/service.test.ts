import { lstat, mkdir, mkdtemp, readFile, symlink, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { describe, expect, test } from "bun:test"
import { ApiSwitchService } from "./service"

async function fixture() {
  return mkdtemp(join(tmpdir(), "unassigned-api-switch-"))
}

describe("ApiSwitchService", () => {
  test("previews and applies Codex model routing without exposing the key", async () => {
    const home = await fixture()
    const path = join(home, ".codex", "config.toml")
    const service = new ApiSwitchService(home)
    const input = { baseURL: "https://relay.example/v1", apiKey: "secret-key", models: [{ id: "gpt-5.6-sol" }] }

    const preview = await service.preview("codex", input)
    expect(preview.changed).toBe(true)
    expect(preview.content).not.toContain(input.apiKey)

    await service.apply("codex", input)
    const content = await readFile(path, "utf8")
    const auth = await readFile(join(home, ".codex", "auth.json"), "utf8")
    expect(auth).toContain('"OPENAI_API_KEY": "secret-key"')
    expect(content).toContain('base_url = "https://relay.example/v1"')
    expect(content).toContain('model_provider = "unassigned"')
    expect(content).toContain('model_catalog_json = "unassigned-model-catalog.json"')
    expect(content).toContain('"gpt-5.6-sol"')
    const catalog = JSON.parse(await readFile(join(home, ".codex", "unassigned-model-catalog.json"), "utf8"))
    expect(catalog.models[0].model).toBe("gpt-5.6-sol")
  })

  test("preserves existing Codex OAuth fields while updating the API key", async () => {
    const home = await fixture()
    await mkdir(join(home, ".codex"), { recursive: true })
    await writeFile(join(home, ".codex", "config.toml"), 'model = "keep-me"\n\n[profiles.keep]\nvalue = true\n')
    await writeFile(join(home, ".codex", "auth.json"), '{"id_token":"oauth","OPENAI_API_KEY":"old"}\n')
    const service = new ApiSwitchService(home)
    await service.apply("codex", { baseURL: "https://relay.example/v1", apiKey: "new", models: [{ id: "model-a" }] })
    const auth = await readFile(join(home, ".codex", "auth.json"), "utf8")
    expect(auth).toContain('"id_token": "oauth"')
    expect(auth).toContain('"OPENAI_API_KEY": "new"')
  })

  test("merges Claude settings and keeps a recoverable backup", async () => {
    const home = await fixture()
    const path = join(home, ".claude", "settings.json")
    await mkdir(join(home, ".claude"), { recursive: true })
    await writeFile(path, '{"original":true}\n')
    const service = new ApiSwitchService(home)
    const input = { baseURL: "https://relay.example/v1", apiKey: "secret-key", models: [{ id: "gpt-5.6-sol" }] }

    await service.apply("claude", input)
    await writeFile(path, '{"keep":true}\n')
    await service.apply("claude", input)
    expect(await readFile(`${path}.unassigned-backup`, "utf8")).toBe('{"original":true}\n')
    await service.restore("claude")
    expect(await readFile(path, "utf8")).toBe('{"original":true}\n')
  })

  test("keeps the first snapshot across repeated applies", async () => {
    const home = await fixture()
    const path = join(home, ".claude", "settings.json")
    const service = new ApiSwitchService(home)
    await service.apply("claude", { baseURL: "https://relay.example/v1", apiKey: "one", models: [{ id: "one" }] })
    await service.apply("claude", { baseURL: "https://relay.example/v1", apiKey: "two", models: [{ id: "two" }] })
    await service.restore("claude")
    await expect(readFile(path, "utf8")).rejects.toMatchObject({ code: "ENOENT" })
  })

  test("rejects insecure remote URLs and symlinked configuration files", async () => {
    const home = await fixture()
    const service = new ApiSwitchService(home)
    const input = { baseURL: "http://relay.example/v1", apiKey: "key", models: [{ id: "model" }] }
    await expect(service.preview("claude", input)).rejects.toThrow("HTTPS")

    const target = join(home, ".claude", "settings.json")
    const real = join(home, "real-settings.json")
    await writeFile(real, "{}\n")
    await mkdir(join(home, ".claude"), { recursive: true })
    await symlink(real, target)
    await expect(service.apply("claude", { ...input, baseURL: "https://relay.example/v1" })).rejects.toThrow("符号链接")
    expect((await lstat(target)).isSymbolicLink()).toBe(true)
  })
})
