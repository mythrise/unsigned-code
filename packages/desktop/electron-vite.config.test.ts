import { expect, test } from "bun:test"
import type { ElectronViteConfig } from "electron-vite"

test("selects node-pty for the runtime architecture instead of the build host", async () => {
  const module = await import("./electron.vite.config.ts?node-pty-runtime")
  const config = module.default as ElectronViteConfig
  const external = config.main?.build?.externalizeDeps
  const plugins = config.main?.plugins ?? []
  const packageJson = await Bun.file(new URL("./package.json", import.meta.url)).json()
  const rootPackageJson = await Bun.file(new URL("../../package.json", import.meta.url)).json()
  const nodePtyVersion = rootPackageJson.workspaces.catalog["@lydell/node-pty"]

  expect(external).toEqual({ include: ["@lydell/node-pty"] })
  expect(
    plugins.flatMap((plugin) => (plugin && typeof plugin === "object" && "name" in plugin ? [plugin.name] : [])),
  ).not.toContain("opencode:node-pty-narrower")
  expect(packageJson.dependencies["@lydell/node-pty"]).toBe("catalog:")

  for (const target of ["darwin-arm64", "darwin-x64", "linux-arm64", "linux-x64", "win32-arm64", "win32-x64"]) {
    expect(packageJson.optionalDependencies[`@lydell/node-pty-${target}`]).toBe(nodePtyVersion)
  }
})
