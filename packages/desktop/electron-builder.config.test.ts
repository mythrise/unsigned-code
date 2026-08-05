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
    name: "unassigned",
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
    expect(config.files).toContain("!resources/installer.nsh")
    expect(config.nsis).toMatchObject({
      oneClick: false,
      perMachine: false,
      allowToChangeInstallationDirectory: false,
      include: "installer.nsh",
      createDesktopShortcut: true,
      createStartMenuShortcut: true,
    })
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

test("uses the unassigned product identity for production", async () => {
  const previous = process.env.OPENCODE_CHANNEL
  process.env.OPENCODE_CHANNEL = "prod"

  const module = await import("./electron-builder.config.ts?compat=prod")
  const config = module.default as Configuration

  if (previous === undefined) delete process.env.OPENCODE_CHANNEL
  else process.env.OPENCODE_CHANNEL = previous

  expect(config.productName).toBe("unassigned code")
  expect(config.artifactName).toBe("unassigned-code-${os}-${arch}.${ext}")
  expect(config.protocols).toEqual({ name: "unassigned code", schemes: ["unsigned"] })
  expect(config.extraResources).toEqual([{ from: "resources/icons", to: "icons" }])
  expect(config.publish).toEqual({
    provider: "github",
    owner: "mythrise",
    repo: "unsigned-code",
    channel: "latest",
  })
})

test("keeps NSIS uninstall cleanup inside application-owned locations", async () => {
  const include = await Bun.file(new URL("./resources/installer.nsh", import.meta.url)).text()

  expect(include).toContain('!define UNSIGNED_INSTALL_FOLDER "unassigned"')
  expect(include).toContain("!macro customPageAfterChangeDir")
  expect(include).toContain('StrCpy $INSTDIR "$INSTDIR\\${UNSIGNED_INSTALL_FOLDER}"')
  expect(include).toContain("!macro customInit")
  expect(include).toContain("!macro customInstall")
  expect(include).toContain('WriteRegStr SHELL_CONTEXT "${UNINSTALL_REGISTRY_KEY}" "InstallLocation" "$INSTDIR"')
  expect(include).toContain("${ifNot} ${isUpdated}")
  expect(include).toContain('RMDir /r "$APPDATA\\${APP_ID}"')
  expect(include).toContain('RMDir /r "$LOCALAPPDATA\\${APP_ID}"')
  expect(include).toContain('RMDir /r "$LOCALAPPDATA\\@unsigned-codedesktop-updater"')
  expect(include).toContain('DeleteRegKey HKCU "Software\\${APP_ID}"')
  expect(include).toContain('DeleteRegKey HKCU "Software\\Classes\\unsigned"')
  expect(include).not.toMatch(/RMDir \/r "\$(?:APPDATA|LOCALAPPDATA)"/)
  expect(include).not.toMatch(/\$(?:DOCUMENTS|PROFILE|DESKTOP)/)
})
