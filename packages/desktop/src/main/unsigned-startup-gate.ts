import type { UnsignedAccountState } from "../shared/unsigned-account"

type UnsignedStartupGateOptions = {
  bootstrap: () => Promise<UnsignedAccountState>
  showLogin: (state: UnsignedAccountState) => void
  showMain: (state: Extract<UnsignedAccountState, { status: "ready" }> | UnsignedAccountState) => void
}

export function createUnsignedStartupGate(options: UnsignedStartupGateOptions) {
  let released = false
  let current: UnsignedAccountState | undefined
  let resolving: Promise<UnsignedAccountState> | undefined

  const resolve = () => {
    if (released && current) return Promise.resolve(current)
    if (resolving) return resolving

    resolving = options
      .bootstrap()
      .then((state) => {
        current = state
        if (state.status === "ready") {
          released = true
          options.showMain(state)
          return state
        }
        options.showLogin(state)
        return state
      })
      .finally(() => {
        resolving = undefined
      })

    return resolving
  }

  return {
    resolve,
    isReleased: () => released,
    state: () => current,
  }
}
