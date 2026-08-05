import { expect, test } from "@playwright/test"
import { mockOpenCodeServer } from "../utils/mock-server"
import { expectAppVisible } from "../utils/waits"

const draftID = "draft_unassigned_wordmark"
const directory = "C:/OpenCode/UnassignedWordmark"
const server = `http://${process.env.PLAYWRIGHT_SERVER_HOST ?? "127.0.0.1"}:${process.env.PLAYWRIGHT_SERVER_PORT ?? "4096"}`

test.use({
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 1,
})

test("renders the unassigned wordmark in the exact workspace center", async ({ page }, testInfo) => {
  await mockOpenCodeServer(page, {
    directory,
    project: {
      id: "proj_unassigned_wordmark",
      worktree: directory,
      vcs: "git",
      name: "unassigned-wordmark",
      time: { created: 1700000000000, updated: 1700000000000 },
      sandboxes: [],
    },
    provider: { all: [], connected: [], default: {} },
    sessions: [],
    pageMessages: () => ({ items: [] }),
  })
  await page.addInitScript(
    ({ directory, draftID, server }) => {
      localStorage.setItem("settings.v3", JSON.stringify({ general: { newLayoutDesigns: true } }))
      localStorage.setItem("opencode-theme-id", "unsigned")
      localStorage.setItem("opencode-color-scheme", "dark")
      localStorage.setItem(
        "opencode.global.dat:server",
        JSON.stringify({
          projects: { local: [{ worktree: directory, expanded: true }] },
          lastProject: { local: directory },
        }),
      )
      localStorage.setItem(
        "opencode.window.browser.dat:tabs",
        JSON.stringify([{ type: "draft", draftID, server, directory }]),
      )
    },
    { directory, draftID, server },
  )

  await page.goto(`/new-session?draftId=${draftID}`)
  await expectAppVisible(page.locator('[data-component="prompt-input"]'))

  const design = page.locator('[data-component="session-new-design"]')
  const wordmark = design.locator('svg[aria-label="unassigned"]')
  await expect(wordmark).toBeVisible()
  await expect(design.locator('svg[aria-label="unsigned code"]')).toHaveCount(0)

  const [designBox, wordmarkBox] = await Promise.all([design.boundingBox(), wordmark.boundingBox()])
  if (!designBox || !wordmarkBox) throw new Error("Wordmark layout bounds are unavailable")

  const designCenter = designBox.x + designBox.width / 2
  const wordmarkCenter = wordmarkBox.x + wordmarkBox.width / 2
  expect(Math.abs(designCenter - wordmarkCenter)).toBeLessThanOrEqual(1)

  const bottle = wordmark.locator("xpath=..").locator('svg[aria-hidden="true"]')
  await expect(bottle).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath("unassigned-wordmark.png") })
})
