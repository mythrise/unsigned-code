import { resolveChannel } from "./utils"
import { readdir, rm } from "node:fs/promises"

const arg = process.argv[2]
const channel = arg === "dev" || arg === "beta" || arg === "prod" ? arg : resolveChannel()

const appId = channel === "prod" ? "io.unsigned.desktop" : `io.unsigned.desktop.${channel}`
const productName =
  channel === "prod" ? "unassigned code" : `unassigned code ${channel.charAt(0).toUpperCase() + channel.slice(1)}`
const summary = `unassigned 中转站 AI 编程桌面工作台${channel !== "prod" ? ` (${channel})` : ""}`

for (const file of await readdir("resources")) {
  if (!file.endsWith(".metainfo.xml")) continue
  await rm(`resources/${file}`)
}

const xml = `<?xml version="1.0" encoding="UTF-8"?>
<component type="desktop-application">
  <id>${appId}</id>

  <metadata_license>CC0-1.0</metadata_license>
  <project_license>MIT</project_license>

  <name>${productName}</name>
  <summary>${summary}</summary>

  <developer id="io.unsigned">
    <name>unassigned</name>
  </developer>

  <description>
    <p>
      unassigned code combines the OpenCode coding runtime with the unassigned model gateway,
      model catalog, account console, documentation, and configurable agent teams.
    </p>
  </description>

  <launchable type="desktop-id">${appId}.desktop</launchable>

  <content_rating type="oars-1.1" />

  <url type="homepage">https://newapi.54-249-214-114.sslip.io</url>
</component>
`

await Bun.write(`resources/${appId}.metainfo.xml`, xml)
console.log(`Generated metainfo for ${channel} at resources/${appId}.metainfo.xml`)
