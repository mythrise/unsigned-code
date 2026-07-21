import { expect, test } from "bun:test"
import type { Configuration } from "electron-builder"

const channels = [
  { channel: "dev", appId: "io.unsigned.desktop.dev" },
  { channel: "beta", appId: "io.unsigned.desktop.beta" },
  { channel: "prod", appId: "io.unsigned.desktop" },
] as const

test("declares a Linux package maintainer email", async () => {
  const packageJson = await Bun.file(new URL("./package.json", import.meta.url)).json()

  expect(packageJson.author).toEqual({
    name: "unansigned",
    email: "179952726+mythrise@users.noreply.github.com",
  })
})

for (const channel of channels) {
  test(`uses one Linux desktop identity for ${channel.channel}`, async () => {
    const previous = process.env.OPENCODE_CHANNEL
    process.env.OPENCODE_CHANNEL = channel.channel

    const module = await import(`./electron-builder.config.ts?channel=${channel.channel}`)
    const config = module.default as Configuration

    if (previous === undefined) delete process.env.OPENCODE_CHANNEL
    else process.env.OPENCODE_CHANNEL = previous

    expect(config.appId).toBe(channel.appId)
    expect(config.extraMetadata?.desktopName).toBe(`${channel.appId}.desktop`)
    expect(config.linux?.executableName).toBe(channel.appId)
    expect(config.linux?.desktop?.entry?.StartupWMClass).toBe(channel.appId)
    if (channel.channel === "dev") expect(config.publish).toBeUndefined()
    else
      expect(config.publish).toEqual({
        provider: "github",
        owner: "mythrise",
        repo: "unsigned-code",
        channel: "latest",
      })
  })
}

test("uses the unansigned product identity for production", async () => {
  const previous = process.env.OPENCODE_CHANNEL
  process.env.OPENCODE_CHANNEL = "prod"

  const module = await import("./electron-builder.config.ts?compat=prod")
  const config = module.default as Configuration

  if (previous === undefined) delete process.env.OPENCODE_CHANNEL
  else process.env.OPENCODE_CHANNEL = previous

  expect(config.productName).toBe("unansigned code")
  expect(config.artifactName).toBe("unansigned-code-${os}-${arch}.${ext}")
  expect(config.protocols).toEqual({ name: "unansigned code", schemes: ["unsigned"] })
  expect(config.extraResources).toEqual([{ from: "resources/icons", to: "icons" }])
  expect(config.publish).toEqual({
    provider: "github",
    owner: "mythrise",
    repo: "unsigned-code",
    channel: "latest",
  })
})
