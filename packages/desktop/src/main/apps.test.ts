import { describe, expect, test } from "bun:test"
import { POWERSHELL7_LOOKUP_TIMEOUT_MS, powerShell7PathFromOutput, resolvePowerShell7Path } from "./apps"

describe("Windows app resolution", () => {
  test("extracts the real PowerShell 7 executable from Appx output", () => {
    expect(
      powerShell7PathFromOutput(
        "\r\nC:\\Program Files\\WindowsApps\\Microsoft.PowerShell_7.6.3.0_x64__8wekyb3d8bbwe\\pwsh.exe\r\n",
      ),
    ).toBe("C:\\Program Files\\WindowsApps\\Microsoft.PowerShell_7.6.3.0_x64__8wekyb3d8bbwe\\pwsh.exe")
    expect(powerShell7PathFromOutput("warning only\n")).toBeUndefined()
  })

  test("bounds the Appx lookup and falls back when PowerShell times out", async () => {
    const observed = { timeout: 0 }
    const result = await resolvePowerShell7Path({
      platform: "win32",
      exec: async (_file, _args, options) => {
        observed.timeout = options.timeout
        throw new Error("The PowerShell lookup timed out")
      },
    })

    expect(result).toBeNull()
    expect(observed.timeout).toBe(POWERSHELL7_LOOKUP_TIMEOUT_MS)
    expect(POWERSHELL7_LOOKUP_TIMEOUT_MS).toBeGreaterThan(0)
  })
})
