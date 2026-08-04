import { describe, expect, test } from "bun:test"
import { UnsignedAccountController, syncLocalUnsignedAuth } from "./unsigned-account"
import type { UnsignedTokenMutationInput } from "../shared/unsigned-account"

const json = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), { status, headers: { "content-type": "application/json" } })

const mutation = (overrides: Partial<UnsignedTokenMutationInput> = {}): UnsignedTokenMutationInput => ({
  name: "Codex 外用密钥",
  enabled: true,
  expiresAt: null,
  day: { limitUSD: 2 },
  week: { limitUSD: 10 },
  month: { limitUSD: 30 },
  projects: [],
  ...overrides,
})

describe("unsigned account controller", () => {
  test("bootstraps and syncs the protected key before loading optional account details", async () => {
    const requests: string[] = []
    const auth: Array<string | null> = []
    const controller = new UnsignedAccountController({
      fetchAccount: async (input) => {
        const url = new URL(input)
        requests.push(url.pathname)
        if (url.pathname !== "/api/desktop/bootstrap") throw new Error(`Unexpected request: ${url.href}`)
        return json({
          success: true,
          data: {
            user: { id: 7, username: "alice" },
            token: {
              id: 11,
              name: "unassigned code 内置密钥",
              purpose: "desktop_internal",
              key: "sk-internal-secret",
              masked_key: "sk-in•••11",
              status: 1,
            },
          },
        })
      },
      syncProviderAuth: async (key) => void auth.push(key),
    })

    const state = await controller.bootstrap()

    expect(requests).toEqual(["/api/desktop/bootstrap"])
    expect(auth).toEqual(["sk-internal-secret"])
    expect(state).toMatchObject({
      status: "ready",
      user: { id: 7, username: "alice" },
      internalToken: { id: 11, internal: true, keyMask: "sk-in•••11" },
      externalTokens: [],
    })
  })

  test("bootstraps the unique internal key and maps project-period quotas", async () => {
    const auth: Array<string | null> = []
    const fetchAccount = async (input: string) => {
      const url = new URL(input)
      if (url.pathname === "/api/desktop/bootstrap")
        return json({
          success: true,
          data: {
            user: { id: 7, username: "alice", display_name: "Alice" },
            token: {
              id: 11,
              name: "unassigned code 内置密钥",
              purpose: "desktop_internal",
              key: "sk-internal-secret",
              masked_key: "sk-in•••11",
              status: 1,
            },
          },
        })
      if (url.pathname === "/api/desktop/tokens")
        return json({
          success: true,
          data: {
            items: [
              {
                id: 11,
                name: "unassigned code 内置密钥",
                purpose: "desktop_internal",
                masked_key: "sk-in•••11",
                status: 1,
              },
              { id: 12, name: "Claude Code", purpose: "external", masked_key: "sk-ex•••12", status: 1 },
            ],
          },
        })
      if (url.pathname === "/api/desktop/token-limits" && url.searchParams.get("token_id") === "11")
        return json({
          success: true,
          data: [
            {
              id: 31,
              token_id: 11,
              project_id: "default",
              project_name: "所有项目",
              daily_limit_usd: 5,
              weekly_limit_usd: 20,
              monthly_limit_usd: 50,
            },
            {
              id: 32,
              token_id: 11,
              project_id: "project_alpha",
              project_name: "Alpha",
              daily_limit_usd: 1,
              weekly_limit_usd: 4,
              monthly_limit_usd: 12,
            },
          ],
        })
      if (url.pathname === "/api/desktop/token-limits" && url.searchParams.get("token_id") === "12")
        return json({ success: true, data: [] })
      if (url.pathname === "/api/desktop/token-limits/31/usage")
        return json({
          success: true,
          data: {
            periods: [
              { period: "day", used_usd: 1.5 },
              { period: "week", used_usd: 3 },
              { period: "month", used_usd: 7 },
            ],
          },
        })
      if (url.pathname === "/api/desktop/token-limits/32/usage")
        return json({ success: true, data: { day: { used_usd: 0.25 } } })
      throw new Error(`Unexpected request: ${url.href}`)
    }
    const controller = new UnsignedAccountController({
      fetchAccount,
      syncProviderAuth: async (key) => void auth.push(key),
    })

    const state = await controller.refresh()

    expect(auth).toEqual(["sk-internal-secret"])
    expect(state.status).toBe("ready")
    expect(state.user).toEqual({ id: 7, username: "alice", displayName: "Alice" })
    expect(state.internalToken?.day).toEqual({ limitUSD: 5, usedUSD: 1.5 })
    expect(state.internalToken?.projects[0]).toMatchObject({
      projectID: "project_alpha",
      projectName: "Alpha",
      day: { limitUSD: 1, usedUSD: 0.25 },
    })
    expect(state.externalTokens.map((token) => token.name)).toEqual(["Claude Code"])
  })

  test("clears local auth only when the account session is unauthorized", async () => {
    const auth: Array<string | null> = []
    const controller = new UnsignedAccountController({
      fetchAccount: async () => json({ success: false, message: "unauthorized" }, 401),
      syncProviderAuth: async (key) => void auth.push(key),
    })

    const state = await controller.refresh()

    expect(state.status).toBe("signed-out")
    expect(auth).toEqual([null])
  })

  test("keeps the previous local auth when the remote service is temporarily unavailable", async () => {
    const auth: Array<string | null> = []
    const controller = new UnsignedAccountController({
      fetchAccount: async () => {
        throw new Error("network unavailable")
      },
      syncProviderAuth: async (key) => void auth.push(key),
    })

    const state = await controller.refresh()

    expect(state.status).toBe("unavailable")
    expect(auth).toEqual([])
    expect(state.message).toContain("设置本机梯子的 HTTP 转发端口")
  })

  test("writes and removes provider auth through the local sidecar control endpoint", async () => {
    const requests: Array<{ url: string; init?: RequestInit }> = []
    const fetcher = async (url: string, init?: RequestInit) => {
      requests.push({ url, init })
      return json(true)
    }
    const ready = { url: "http://127.0.0.1:1234", username: "opencode", password: "password" }

    await syncLocalUnsignedAuth(ready, "sk-secret", fetcher)
    await syncLocalUnsignedAuth(ready, null, fetcher)

    expect(requests[0]?.url).toBe("http://127.0.0.1:1234/auth/unsigned")
    expect(requests[0]?.init?.method).toBe("PUT")
    expect(requests[0]?.init?.body).toBe(JSON.stringify({ type: "api", key: "sk-secret" }))
    expect(new Headers(requests[0]?.init?.headers).get("authorization")).toBe(
      `Basic ${Buffer.from("opencode:password").toString("base64")}`,
    )
    expect(requests[1]?.url).toBe("http://127.0.0.1:1234/global/dispose")
    expect(requests[1]?.init?.method).toBe("POST")
    expect(requests[2]?.init?.method).toBe("DELETE")
    expect(requests[3]?.url).toBe("http://127.0.0.1:1234/global/dispose")
  })

  test("never reveals a protected internal key", async () => {
    let requested = false
    const controller = new UnsignedAccountController({
      fetchAccount: async (input) => {
        const url = new URL(input)
        if (url.pathname.endsWith("/key")) requested = true
        if (url.pathname === "/api/desktop/bootstrap")
          return json({
            success: true,
            data: {
              user: { id: 1, username: "user" },
              token: { id: 2, purpose: "desktop_internal", key: "sk-internal", status: 1 },
            },
          })
        if (url.pathname === "/api/desktop/tokens")
          return json({ data: [{ id: 2, purpose: "desktop_internal", status: 1 }] })
        if (url.pathname === "/api/desktop/token-limits") return json({ data: [] })
        throw new Error(`Unexpected request: ${url.href}`)
      },
      syncProviderAuth: async () => undefined,
    })
    await controller.refresh()

    await expect(controller.reveal(2)).rejects.toThrow("不允许显示")
    expect(requested).toBe(false)
  })

  test("protects the internal key before account state has been hydrated", async () => {
    let destructiveRequest = false
    const controller = new UnsignedAccountController({
      fetchAccount: async (input, init) => {
        const url = new URL(input)
        if ((init?.method === "DELETE" || url.pathname.endsWith("/key")) && url.pathname.includes("/tokens/27")) {
          destructiveRequest = true
        }
        if (url.pathname === "/api/desktop/bootstrap")
          return json({
            success: true,
            data: {
              user: { id: 2, username: "alice" },
              token: { id: 27, purpose: "desktop_internal", key: "sk-internal", status: 1 },
            },
          })
        if (url.pathname === "/api/desktop/tokens")
          return json({ data: [{ id: 27, purpose: "desktop_internal", status: 1 }] })
        if (url.pathname === "/api/desktop/token-limits") return json({ data: [] })
        throw new Error(`Unexpected request: ${url.href}`)
      },
      syncProviderAuth: async () => undefined,
    })

    await expect(controller.delete(27)).rejects.toThrow("不能删除")
    await expect(controller.reveal(27)).rejects.toThrow("不允许显示")
    expect(destructiveRequest).toBe(false)
  })

  test("validates quota inputs before creating an external key", async () => {
    const controller = new UnsignedAccountController({
      fetchAccount: async () => {
        throw new Error("should not fetch")
      },
      syncProviderAuth: async () => undefined,
    })

    await expect(controller.create(mutation({ day: { limitUSD: -1 } }))).rejects.toThrow("限额")
    await expect(controller.create(mutation({ day: { limitUSD: Number.NaN } }))).rejects.toThrow("限额")
    await expect(controller.create(mutation({ expiresAt: "2027-02-31T23:59:59.999Z" }))).rejects.toThrow("过期")
  })
})
