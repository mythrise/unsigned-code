export function hasCustomAgent(items: Array<{ native?: boolean }>) {
  return items.some((item) => item.native === false)
}

/**
 * unansigned code keeps the primary-agent control discoverable even before a
 * user has created a custom cluster. The regular OpenCode behavior remains
 * controlled by the user's custom-agent setting (or an existing custom agent).
 */
export function shouldShowAgentSelector(input: {
  showCustomAgents: boolean
  unsignedProvider: boolean
  agents: Array<{ native?: boolean }>
}) {
  return input.showCustomAgents || input.unsignedProvider || hasCustomAgent(input.agents)
}

export function resolveAgent<T extends { name: string }>(items: T[], name?: string) {
  return items.find((item) => item.name === name) ?? items.find((item) => item.name === "build") ?? items[0]
}
