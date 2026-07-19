export type UnsignedQuotaLimit = {
  limitUSD: number | null
  usedUSD?: number
  resetAt?: string
}

export type UnsignedProjectQuota = {
  projectID: string
  projectName: string
  day: UnsignedQuotaLimit
  week: UnsignedQuotaLimit
  month: UnsignedQuotaLimit
}

export type UnsignedTokenSummary = {
  id: number
  name: string
  keyMask: string
  enabled: boolean
  internal: boolean
  createdAt?: string
  expiresAt?: string | null
  day: UnsignedQuotaLimit
  week: UnsignedQuotaLimit
  month: UnsignedQuotaLimit
  projects: UnsignedProjectQuota[]
}

export type UnsignedAccountState = {
  status: "signed-out" | "ready" | "unavailable"
  user?: {
    id: number
    username: string
    displayName?: string
  }
  internalToken?: UnsignedTokenSummary
  externalTokens: UnsignedTokenSummary[]
  message?: string
}

export type UnsignedTokenMutationInput = {
  name: string
  enabled: boolean
  expiresAt: string | null
  day: UnsignedQuotaLimit
  week: UnsignedQuotaLimit
  month: UnsignedQuotaLimit
  projects: UnsignedProjectQuota[]
}
